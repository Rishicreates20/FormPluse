package com.formpulse.app.data

import android.content.Context
import android.net.Uri
import android.util.Base64
import com.formpulse.engine.ExerciseType
import com.formpulse.engine.Plan
import com.formpulse.engine.PlanStep
import com.formpulse.engine.Plans
import com.formpulse.engine.SlotResult
import com.formpulse.engine.WorkoutRun
import kotlinx.serialization.builtins.ListSerializer
import com.formpulse.engine.SetSummary
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.ExperimentalSerializationApi
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNamingStrategy
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull
import kotlinx.serialization.json.put
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.security.MessageDigest
import java.security.SecureRandom
import java.time.Instant
import java.time.OffsetDateTime
import kotlin.math.abs
import kotlin.math.roundToInt

/**
 * Accounts and cloud history in the same Supabase project as the web app
 * (tables profiles, exercise_sets, form_events; row-level security keeps each
 * account's rows private). The URL and publishable key are public by design.
 *
 * The app stays local-first: every set is saved on the phone, and when someone
 * is signed in it is also written to their account. Signing in merges both
 * ways by the set's client id, exactly like web/src/lib/cloud.ts.
 */
object Supabase {
    const val URL = "https://lbwqdgoiuluawefnmdqq.supabase.co"
    const val KEY = "sb_publishable_GFG27wUgeYbVT-WOSj78CA_2K3w0Lbj"
    const val SITE = "https://formpulse-pink.vercel.app/"

    /** Where Google sign-in and email links return to (manifest intent filter on MainActivity). */
    const val CALLBACK = "formpulse://auth-callback"
}

@Serializable
data class AuthSession(
    val accessToken: String,
    val refreshToken: String,
    val expiresAt: Long,
    val userId: String,
    val email: String,
)

data class SyncState(
    val busy: Boolean = false,
    val lastSync: Long = 0L,
    val error: String? = null,
)

class CloudException(message: String) : Exception(message)

class AccountStore(context: Context) {
    private val prefs = context.getSharedPreferences("formpulse_account", Context.MODE_PRIVATE)
    private val json = Json { ignoreUnknownKeys = true; encodeDefaults = true }

    @OptIn(ExperimentalSerializationApi::class)
    private val wire = Json {
        ignoreUnknownKeys = true
        encodeDefaults = true
        namingStrategy = JsonNamingStrategy.SnakeCase
        coerceInputValues = true
    }

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val lock = Mutex()

    private val _session = MutableStateFlow(loadSession())
    val session: StateFlow<AuthSession?> = _session.asStateFlow()

    private val _sync = MutableStateFlow(SyncState(lastSync = prefs.getLong("lastSync", 0L)))
    val sync: StateFlow<SyncState> = _sync.asStateFlow()

    private fun loadSession(): AuthSession? =
        prefs.getString("session", null)?.let { runCatching { json.decodeFromString<AuthSession>(it) }.getOrNull() }

    private fun saveSession(s: AuthSession?) {
        _session.value = s
        prefs.edit().apply { if (s == null) remove("session") else putString("session", json.encodeToString(s)) }.apply()
    }

    // ---------------------------------------------------------------- auth

    suspend fun signIn(email: String, password: String) {
        val body = buildJsonObject { put("email", email.trim()); put("password", password) }
        val res = request("POST", "/auth/v1/token?grant_type=password", body, auth = false)
        saveSession(parseSession(res.jsonObject))
    }

    /** Returns true when the account is ready, false when the email still needs confirming. */
    suspend fun signUp(email: String, password: String, name: String): Boolean {
        val body = buildJsonObject {
            put("email", email.trim()); put("password", password)
            put("data", buildJsonObject { if (name.isNotBlank()) put("display_name", name.trim()) })
        }
        val res = request("POST", "/auth/v1/signup?redirect_to=${enc(Supabase.SITE)}", body, auth = false).jsonObject
        if (res["access_token"] == null) return false
        saveSession(parseSession(res))
        return true
    }

    suspend fun sendPasswordReset(email: String) {
        request("POST", "/auth/v1/recover?redirect_to=${enc(Supabase.SITE)}", buildJsonObject { put("email", email.trim()) }, auth = false)
    }

    fun signOut() {
        val s = _session.value ?: return
        saveSession(null)
        _sync.value = SyncState()
        prefs.edit().remove("lastSync").apply()
        scope.launch { runCatching { http("POST", "/auth/v1/logout", null, s.accessToken) } }
    }

    // ------------------------------------------- browser sign-in (Google, email link)
    // Both use Supabase's PKCE flow: the app keeps a secret verifier, the browser
    // comes back to formpulse://auth-callback?code=..., and the code is swapped
    // for a session. Accounts are matched by email, so Google and password
    // sign-ins for the same address land in the same account.

    private val _authError = MutableStateFlow<String?>(null)
    /** Last failure from a Google or email-link sign-in, shown on the sign-in screen. */
    val authError: StateFlow<String?> = _authError.asStateFlow()

    fun clearAuthError() { _authError.value = null }

    /** URL to open in the browser to sign in with Google. */
    fun googleSignInUrl(): String {
        val challenge = newPkceChallenge()
        return "${Supabase.URL}/auth/v1/authorize?provider=google&redirect_to=${enc(Supabase.CALLBACK)}" +
            "&code_challenge=$challenge&code_challenge_method=s256"
    }

    /** Email a one-tap sign-in link (creates the account if the email is new). */
    suspend fun sendMagicLink(email: String) {
        val body = buildJsonObject {
            put("email", email.trim()); put("create_user", true)
            put("code_challenge", newPkceChallenge()); put("code_challenge_method", "s256")
        }
        request("POST", "/auth/v1/otp?redirect_to=${enc(Supabase.CALLBACK)}", body, auth = false)
    }

    fun isAuthCallback(uri: Uri?): Boolean = uri?.scheme == "formpulse" && uri.host == "auth-callback"

    /** Finish a browser sign-in when the app is opened from the callback link. */
    fun handleAuthCallback(uri: Uri) {
        scope.launch {
            try {
                completeAuthCallback(uri)
                _authError.value = null
            } catch (e: Exception) {
                _authError.value = e.message ?: "Sign-in failed. Try again."
                return@launch
            }
            runCatching { syncNow() }
        }
    }

    private suspend fun completeAuthCallback(uri: Uri) {
        val params = HashMap<String, String>()
        for (part in listOfNotNull(uri.encodedQuery, uri.encodedFragment)) {
            for (kv in part.split("&")) {
                val i = kv.indexOf('=')
                if (i > 0) params[Uri.decode(kv.substring(0, i))] = Uri.decode(kv.substring(i + 1).replace("+", " "))
            }
        }
        params["error_description"]?.let { throw CloudException(friendlyAuthError(it)) }
        params["error"]?.let { throw CloudException(friendlyAuthError(it)) }
        val code = params["code"]
        if (code != null) {
            val verifier = prefs.getString("pkce", null)
                ?: throw CloudException("This link was opened on a different phone or already used. Request a new one here.")
            val body = buildJsonObject { put("auth_code", code); put("code_verifier", verifier) }
            val res = try {
                request("POST", "/auth/v1/token?grant_type=pkce", body, auth = false)
            } catch (e: CloudException) {
                throw CloudException(friendlyAuthError(e.message ?: ""))
            }
            prefs.edit().remove("pkce").apply()
            saveSession(parseSession(res.jsonObject))
            return
        }
        // Older implicit-flow links carry the tokens directly.
        val access = params["access_token"] ?: throw CloudException("Sign-in didn't finish. Try again.")
        val user = http("GET", "/auth/v1/user", null, access).jsonObject
        saveSession(parseSession(buildJsonObject {
            put("access_token", access)
            put("refresh_token", params["refresh_token"] ?: "")
            put("expires_in", params["expires_in"]?.toLongOrNull() ?: 3600L)
            put("user", user)
        }))
    }

    private fun friendlyAuthError(raw: String): String = when {
        raw.contains("flow state", true) || raw.contains("code verifier", true) ->
            "This link was opened on a different phone or already used. Request a new one here."
        raw.contains("expired", true) || raw.contains("invalid", true) -> "That link has expired. Request a new one."
        raw.contains("provider is not enabled", true) || raw.contains("Unsupported provider", true) ->
            "Google sign-in isn't switched on yet. Use email for now."
        raw.contains("access_denied", true) -> "Sign-in was cancelled."
        else -> raw.replaceFirstChar { it.uppercase() }
    }

    /** Make and remember a PKCE verifier; returns its S256 challenge. */
    private fun newPkceChallenge(): String {
        val bytes = ByteArray(48).also { SecureRandom().nextBytes(it) }
        val flags = Base64.URL_SAFE or Base64.NO_PADDING or Base64.NO_WRAP
        val verifier = Base64.encodeToString(bytes, flags)
        prefs.edit().putString("pkce", verifier).commit()
        val digest = MessageDigest.getInstance("SHA-256").digest(verifier.toByteArray(Charsets.US_ASCII))
        return Base64.encodeToString(digest, flags)
    }

    private fun parseSession(o: JsonObject): AuthSession {
        val user = o["user"]?.jsonObject ?: throw CloudException("Sign-in failed. Try again.")
        val expiresIn = o["expires_in"]?.jsonPrimitive?.longOrNull ?: 3600
        return AuthSession(
            accessToken = o.str("access_token") ?: throw CloudException("Sign-in failed. Try again."),
            refreshToken = o.str("refresh_token") ?: "",
            expiresAt = System.currentTimeMillis() + expiresIn * 1000,
            userId = user.str("id") ?: "",
            email = user.str("email") ?: "",
        )
    }

    private suspend fun token(): String {
        val s = _session.value ?: throw CloudException("Not signed in")
        if (System.currentTimeMillis() < s.expiresAt - 60_000) return s.accessToken
        val res = try {
            request("POST", "/auth/v1/token?grant_type=refresh_token", buildJsonObject { put("refresh_token", s.refreshToken) }, auth = false)
        } catch (e: CloudException) {
            saveSession(null)
            throw CloudException("Your session expired. Sign in again.")
        }
        val fresh = parseSession(res.jsonObject)
        saveSession(fresh)
        return fresh.accessToken
    }

    // ---------------------------------------------------------------- sets

    /** Upload one set in the background (after it is saved on the phone). */
    fun pushInBackground(rec: SetRecord) {
        if (_session.value == null || !uploadable(rec)) return
        scope.launch {
            lock.withLock {
                runCatching { pushSet(rec) }
                    .onSuccess { AppGraph.history.markSynced(rec.id) }
                    .onFailure { _sync.value = _sync.value.copy(error = it.message) }
            }
        }
    }

    fun deleteInBackground(rec: SetRecord) {
        if (_session.value == null || !uploadable(rec)) return
        scope.launch {
            runCatching { request("DELETE", "/rest/v1/exercise_sets?client_id=eq.${enc(rec.cloudId)}", null) }
        }
    }

    fun syncInBackground() {
        if (_session.value == null) return
        scope.launch { runCatching { syncNow() } }
    }

    /** Merge phone and account history: upload what the account lacks, download the rest. */
    suspend fun syncNow(): Unit = lock.withLock {
        if (_session.value == null) return@withLock
        _sync.value = _sync.value.copy(busy = true, error = null)
        try {
            syncProfile()
            val rows = request("GET", "/rest/v1/exercise_sets?select=*&order=started_at.desc&limit=1000", null).jsonArray
            val remote = rows.mapNotNull { runCatching { fromRow(it.jsonObject) }.getOrNull() }
            val remoteIds = remote.map { it.cloudId }.toSet()
            val local = AppGraph.history.sets.value
            for (r in local) {
                if (r.cloudId !in remoteIds && uploadable(r)) pushSet(r)
            }
            val merged = LinkedHashMap<String, SetRecord>()
            for (r in local) merged[r.cloudId] = r.copy(synced = r.cloudId in remoteIds || uploadable(r))
            for (r in remote) merged[r.cloudId] = merged[r.cloudId]?.let { it.copy(summary = r.summary, synced = true) } ?: r
            AppGraph.history.replaceAll(merged.values.toList())
            runCatching { syncPlans() }
            val now = System.currentTimeMillis()
            prefs.edit().putLong("lastSync", now).apply()
            _sync.value = SyncState(busy = false, lastSync = now)
        } catch (e: Exception) {
            _sync.value = _sync.value.copy(busy = false, error = e.message ?: "Sync failed")
            throw e
        }
        Unit
    }

    // ---------------------------------------------------------------- plans

    /** Save a plan (or a deleted plan's tombstone) to the account in the background. */
    fun pushPlanInBackground(plan: Plan) {
        if (_session.value == null || plan.builtIn) return
        scope.launch {
            runCatching { pushPlan(plan) }.onSuccess { AppGraph.plans.upsert(plan.copy(synced = true)) }
        }
    }

    fun pushRunInBackground(run: WorkoutRun) {
        if (_session.value == null) return
        scope.launch {
            runCatching { pushRun(run) }.onSuccess { AppGraph.plans.saveRun(run.copy(synced = true)) }
        }
    }

    private suspend fun pushPlan(plan: Plan) {
        val uid = _session.value?.userId ?: return
        val row = buildJsonObject {
            put("user_id", uid)
            put("client_id", plan.id)
            put("name", plan.name.take(Plans.MAX_NAME).ifBlank { "Workout" })
            put("steps", json.encodeToJsonElement(ListSerializer(PlanStep.serializer()), plan.steps.map(Plans::normalize)))
            put("archived", plan.archived)
            put("updated_at", Instant.ofEpochMilli(plan.updatedAt).toString())
        }
        request("POST", "/rest/v1/workout_plans?on_conflict=user_id,client_id", JsonArray(listOf(row)), prefer = "resolution=merge-duplicates,return=minimal")
    }

    private suspend fun pushRun(run: WorkoutRun) {
        val uid = _session.value?.userId ?: return
        val t = Plans.totals(run.results)
        val row = buildJsonObject {
            put("user_id", uid)
            put("client_id", run.id)
            put("plan_client_id", run.planId)
            put("plan_name", run.planName)
            put("started_at", Instant.ofEpochMilli(run.startedAt).toString())
            put("finished_at", run.finishedAt?.let { JsonPrimitive(Instant.ofEpochMilli(it).toString()) } ?: JsonNull)
            put("total_sets", run.totalSets)
            put("completed_sets", t.done)
            put("valid_reps", t.valid)
            put("partial_reps", t.partial)
            put("form_score", t.avgScore?.roundToInt())
            put("set_client_ids", JsonArray(run.results.mapNotNull { it.setId }.map { JsonPrimitive(it) }))
            put("results", json.encodeToJsonElement(ListSerializer(SlotResult.serializer()), run.results))
        }
        request("POST", "/rest/v1/workout_sessions?on_conflict=user_id,client_id", JsonArray(listOf(row)), prefer = "resolution=merge-duplicates,return=minimal")
    }

    /** Merge plans (newest edit wins) and finished workouts (by id) with the account. */
    private suspend fun syncPlans() {
        val store = AppGraph.plans
        val planRows = request("GET", "/rest/v1/workout_plans?select=client_id,name,steps,archived,updated_at&limit=500", null).jsonArray
        val remotePlans = planRows.mapNotNull { el ->
            runCatching {
                val o = el.jsonObject
                Plan(
                    id = o.str("client_id")!!,
                    name = o.str("name") ?: "Workout",
                    steps = json.decodeFromJsonElement(ListSerializer(PlanStep.serializer()), o["steps"]!!).map(Plans::normalize),
                    archived = (o["archived"] as? JsonPrimitive)?.contentOrNull == "true",
                    updatedAt = o.str("updated_at")?.let { OffsetDateTime.parse(it).toInstant().toEpochMilli() } ?: 0L,
                    synced = true,
                )
            }.getOrNull()
        }.associateBy { it.id }
        val merged = LinkedHashMap<String, Plan>()
        for (p in store.custom.value) {
            val r = remotePlans[p.id]
            if (r == null || p.updatedAt > r.updatedAt) {
                val ok = runCatching { pushPlan(p) }.isSuccess
                merged[p.id] = p.copy(synced = ok)
            } else merged[p.id] = r
        }
        for ((id, r) in remotePlans) if (id !in merged) merged[id] = r
        store.replacePlans(merged.values.toList())

        val runRows = request(
            "GET",
            "/rest/v1/workout_sessions?select=client_id,plan_client_id,plan_name,started_at,finished_at,total_sets,results&order=started_at.desc&limit=200",
            null,
        ).jsonArray
        val remoteRuns = runRows.mapNotNull { el ->
            runCatching {
                val o = el.jsonObject
                WorkoutRun(
                    id = o.str("client_id")!!,
                    planId = o.str("plan_client_id") ?: "",
                    planName = o.str("plan_name") ?: "Workout",
                    startedAt = OffsetDateTime.parse(o.str("started_at")!!).toInstant().toEpochMilli(),
                    finishedAt = o.str("finished_at")?.let { OffsetDateTime.parse(it).toInstant().toEpochMilli() },
                    totalSets = (o["total_sets"] as? JsonPrimitive)?.contentOrNull?.toIntOrNull() ?: 0,
                    results = o["results"]?.let { json.decodeFromJsonElement(ListSerializer(SlotResult.serializer()), it) } ?: emptyList(),
                    synced = true,
                )
            }.getOrNull()
        }
        val remoteIds = remoteRuns.map { it.id }.toSet()
        val runs = LinkedHashMap<String, WorkoutRun>()
        for (r in store.runs.value) {
            if (r.id in remoteIds) continue
            runs[r.id] = r.copy(synced = runCatching { pushRun(r) }.isSuccess)
        }
        for (r in remoteRuns) runs[r.id] = r
        store.replaceRuns(runs.values.toList())
    }

    fun deleteCloudInBackground() {
        if (_session.value == null) return
        scope.launch { lock.withLock { runCatching { deleteCloudHistory() } } }
    }

    suspend fun deleteCloudHistory() {
        val uid = _session.value?.userId ?: return
        request("DELETE", "/rest/v1/exercise_sets?user_id=eq.${enc(uid)}", null)
    }

    private suspend fun syncProfile() {
        val uid = _session.value?.userId ?: return
        val rows = request("GET", "/rest/v1/profiles?select=display_name&id=eq.${enc(uid)}", null).jsonArray
        val remoteName = rows.firstOrNull()?.jsonObject?.str("display_name")
        val localName = AppGraph.settings.state.value.name
        if (!remoteName.isNullOrBlank()) {
            if (remoteName != localName) AppGraph.settings.update { it.copy(name = remoteName) }
        } else if (localName.isNotBlank()) {
            saveDisplayName(localName)
        }
    }

    suspend fun saveDisplayName(name: String) {
        val uid = _session.value?.userId ?: return
        val body = buildJsonObject { put("id", uid); put("display_name", name); put("updated_at", Instant.now().toString()) }
        request("POST", "/rest/v1/profiles?on_conflict=id", body, prefer = "resolution=merge-duplicates,return=minimal")
    }

    /** Range-of-motion checks are phone-only: the shared table only takes the five rep exercises. */
    private fun uploadable(rec: SetRecord) = webExercise(rec.exercise) != null

    private suspend fun pushSet(rec: SetRecord) {
        val uid = _session.value?.userId ?: return
        val res = request(
            "POST", "/rest/v1/exercise_sets?on_conflict=user_id,client_id&select=id",
            JsonArray(listOf(toRow(rec, uid))),
            prefer = "resolution=merge-duplicates,return=representation",
        )
        val setId = res.jsonArray.firstOrNull()?.jsonObject?.str("id") ?: throw CloudException("Couldn't save the set")
        request("DELETE", "/rest/v1/form_events?set_id=eq.$setId", null)
        val events = rec.summary.formEvents
        if (events.isNotEmpty()) {
            val arr = buildJsonArray {
                for (e in events) add(buildJsonObject {
                    put("set_id", setId); put("user_id", uid)
                    put("rep_number", e.repNumber); put("fault_code", e.faultCode)
                    put("severity", severityOf(e.faultCode, e.severity.name))
                    put("timestamp_ms", maxOf(0L, e.timestampMs))
                })
            }
            request("POST", "/rest/v1/form_events", arr, prefer = "return=minimal")
        }
    }

    private fun severityOf(code: String, sev: String) =
        if (code == "SHALLOW_DEPTH" || code.startsWith("INCOMPLETE") || sev == "WARNING") "warn" else "fault"

    private fun toRow(rec: SetRecord, uid: String): JsonObject {
        val s = rec.summary
        val summaryJson = wire.encodeToJsonElement(SetSummary.serializer(), s)
        return buildJsonObject {
            put("user_id", uid)
            put("client_id", rec.cloudId)
            put("exercise", webExercise(rec.exercise))
            put("set_number", 1)
            put("source", if (rec.source == "video") "file" else "camera")
            put("file_name", rec.videoName?.let { JsonPrimitive(it) } ?: JsonNull)
            put("camera_view", rec.cameraView.lowercase().takeIf { it == "side" || it == "front" })
            put("started_at", Instant.ofEpochMilli(rec.startedAt).toString())
            put("duration_sec", rec.durationS)
            put("valid_reps", s.validReps)
            put("partial_reps", s.partialReps)
            put("form_score", s.formScore?.roundToInt()?.coerceIn(0, 100))
            put("avg_rom_deg", s.avgRomDeg)
            put("avg_tempo_sec", s.avgTempoSec)
            put("time_under_tension_sec", s.timeUnderTensionSec)
            put("summary", summaryJson)
            put("timeline", buildJsonArray {
                for (r in s.reps) add(buildJsonObject {
                    put("startMs", maxOf(0L, r.tEndMs - (r.durationS * 1000).toLong()))
                    put("endMs", r.tEndMs)
                    put("valid", r.valid)
                    put("faults", JsonArray(r.faults.map { JsonPrimitive(it) }))
                })
            })
            put("miscounts", JsonArray(emptyList()))
        }
    }

    private fun fromRow(r: JsonObject): SetRecord {
        val clientId = r.str("client_id") ?: throw CloudException("bad row")
        val type = when (r.str("exercise")) {
            "squat" -> ExerciseType.SQUAT
            "pushup" -> ExerciseType.PUSHUP
            "curl" -> ExerciseType.CURL
            "lunge" -> ExerciseType.LUNGE
            "press" -> ExerciseType.PRESS
            else -> throw CloudException("unknown exercise")
        }
        val summary = r["summary"]?.let { wire.decodeFromJsonElement(SetSummary.serializer(), it) }
            ?: SetSummary(exerciseType = type.code)
        val started = r.str("started_at")?.let { runCatching { OffsetDateTime.parse(it).toInstant().toEpochMilli() }.getOrNull() } ?: 0L
        return SetRecord(
            id = clientId.toLongOrNull() ?: (abs(clientId.hashCode().toLong()) + 1_000_000_000_000_000L),
            exercise = type.code,
            startedAt = started,
            durationS = r["duration_sec"]?.jsonPrimitive?.doubleOrNull ?: summary.timeUnderTensionSec,
            source = if (r.str("source") == "file") "video" else "live",
            cameraView = (r.str("camera_view") ?: "side").uppercase(),
            videoName = r.str("file_name"),
            summary = summary.copy(exerciseType = summary.exerciseType.ifBlank { type.code }),
            clientId = clientId.takeIf { it.toLongOrNull() == null },
            synced = true,
        )
    }

    // ---------------------------------------------------------------- http

    private suspend fun request(method: String, path: String, body: JsonElement?, auth: Boolean = true, prefer: String? = null): JsonElement {
        val bearer = if (auth) token() else null
        return http(method, path, body, bearer, prefer)
    }

    private suspend fun http(method: String, path: String, body: JsonElement?, bearer: String?, prefer: String? = null): JsonElement =
        withContext(Dispatchers.IO) {
            val conn = try {
                (URL(Supabase.URL + path).openConnection() as HttpURLConnection).apply {
                    requestMethod = method
                    connectTimeout = 15_000
                    readTimeout = 20_000
                    setRequestProperty("apikey", Supabase.KEY)
                    setRequestProperty("Authorization", "Bearer ${bearer ?: Supabase.KEY}")
                    setRequestProperty("Accept", "application/json")
                    if (prefer != null) setRequestProperty("Prefer", prefer)
                    if (body != null) {
                        doOutput = true
                        setRequestProperty("Content-Type", "application/json")
                        outputStream.use { it.write(body.toString().toByteArray()) }
                    }
                }
            } catch (e: IOException) {
                throw CloudException("No connection. Check your internet and try again.")
            }
            try {
                val code = try { conn.responseCode } catch (e: IOException) {
                    throw CloudException("No connection. Check your internet and try again.")
                }
                val text = (if (code in 200..299) conn.inputStream else conn.errorStream)
                    ?.bufferedReader()?.use { it.readText() }.orEmpty()
                val parsed = if (text.isBlank()) JsonNull else runCatching { json.parseToJsonElement(text) }.getOrDefault(JsonNull)
                if (code !in 200..299) throw CloudException(errorMessage(parsed, code))
                parsed
            } finally {
                conn.disconnect()
            }
        }

    private fun errorMessage(e: JsonElement, code: Int): String {
        val o = e as? JsonObject
        val raw = o?.let { it.str("error_description") ?: it.str("msg") ?: it.str("message") ?: it.str("error") }
        return when {
            raw == null -> "Something went wrong ($code). Try again."
            raw.contains("Invalid login", true) -> "Wrong email or password."
            raw.contains("Email not confirmed", true) -> "Confirm your email first. Check your inbox for the link."
            raw.contains("already registered", true) -> "That email already has an account. Sign in instead."
            else -> raw.replaceFirstChar { it.uppercase() }
        }
    }

    private fun JsonObject.str(k: String): String? = (this[k] as? JsonPrimitive)?.takeIf { it !is JsonNull }?.contentOrNull

    private fun enc(s: String) = URLEncoder.encode(s, "UTF-8")

    companion object {
        fun webExercise(code: String): String? = when (code) {
            "SQUAT" -> "squat"
            "PUSHUP" -> "pushup"
            "BICEP_CURL" -> "curl"
            "LUNGE" -> "lunge"
            "SHOULDER_PRESS" -> "press"
            else -> null
        }
    }
}
