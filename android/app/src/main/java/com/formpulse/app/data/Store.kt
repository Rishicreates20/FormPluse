package com.formpulse.app.data

import android.content.Context
import com.formpulse.app.ui.theme.ThemeMode
import com.formpulse.engine.ExerciseType
import com.formpulse.engine.SetSummary
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.serialization.Serializable
import kotlinx.serialization.decodeFromString
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import java.io.File

enum class CameraView { SIDE, FRONT }

data class Settings(
    val onboarded: Boolean = false,
    val theme: ThemeMode = ThemeMode.DARK,
    val spokenCues: Boolean = true,
    val use3d: Boolean = true,
    val defaultView: CameraView = CameraView.SIDE,
    val name: String = "",
    val weeklyGoal: Int = 15,
    val experience: String = "Intermediate",
    val targetReps: Int = 0,
    val lastExercise: ExerciseType = ExerciseType.SQUAT,
    /** Train starts in auto-detect mode: the exercise is named from the movement. */
    val autoDetect: Boolean = true,
    val memberSince: Long = 0L,
    /** Daily ring goals on the Progress tab. */
    val goalReps: Int = 60,
    val goalMinutes: Int = 10,
    val goalScore: Int = 80,
)

/** App settings in SharedPreferences, exposed as a StateFlow. */
class SettingsStore(context: Context) {
    private val prefs = context.getSharedPreferences("formpulse", Context.MODE_PRIVATE)
    private val _state = MutableStateFlow(load())
    val state: StateFlow<Settings> = _state.asStateFlow()

    private fun load(): Settings {
        val p = prefs
        var since = p.getLong("memberSince", 0L)
        if (since == 0L) {
            since = System.currentTimeMillis()
            p.edit().putLong("memberSince", since).apply()
        }
        return Settings(
            onboarded = p.getBoolean("onboarded", false),
            theme = runCatching { ThemeMode.valueOf(p.getString("theme", "DARK")!!) }.getOrDefault(ThemeMode.DARK),
            spokenCues = p.getBoolean("spokenCues", true),
            use3d = p.getBoolean("use3d", true),
            defaultView = runCatching { CameraView.valueOf(p.getString("defaultView", "SIDE")!!) }.getOrDefault(CameraView.SIDE),
            name = p.getString("name", "") ?: "",
            weeklyGoal = p.getInt("weeklyGoal", 15),
            experience = p.getString("experience", "Intermediate") ?: "Intermediate",
            targetReps = p.getInt("targetReps", 0),
            lastExercise = runCatching { ExerciseType.valueOf(p.getString("lastExercise", "SQUAT")!!) }.getOrDefault(ExerciseType.SQUAT),
            autoDetect = p.getBoolean("autoDetect", true),
            memberSince = since,
            goalReps = p.getInt("goalReps", 60),
            goalMinutes = p.getInt("goalMinutes", 10),
            goalScore = p.getInt("goalScore", 80),
        )
    }

    fun update(f: (Settings) -> Settings) {
        _state.update(f)
        val s = _state.value
        prefs.edit()
            .putBoolean("onboarded", s.onboarded)
            .putString("theme", s.theme.name)
            .putBoolean("spokenCues", s.spokenCues)
            .putBoolean("use3d", s.use3d)
            .putString("defaultView", s.defaultView.name)
            .putString("name", s.name)
            .putInt("weeklyGoal", s.weeklyGoal)
            .putString("experience", s.experience)
            .putInt("targetReps", s.targetReps)
            .putString("lastExercise", s.lastExercise.name)
            .putInt("goalReps", s.goalReps)
            .putInt("goalMinutes", s.goalMinutes)
            .putInt("goalScore", s.goalScore)
            .putBoolean("autoDetect", s.autoDetect)
            .apply()
    }
}

/** One finished set. Only numbers are stored, never frames or video. */
@Serializable
data class SetRecord(
    val id: Long,
    val exercise: String,
    val startedAt: Long,
    val durationS: Double,
    val source: String = "live",
    val cameraView: String = "SIDE",
    val videoName: String? = null,
    val summary: SetSummary,
    /** Id in the account's cloud history when it isn't [id] (sets made on the web). */
    val clientId: String? = null,
    /** True once this set is stored in the signed-in account. */
    val synced: Boolean = false,
) {
    val cloudId: String get() = clientId ?: id.toString()
    val type: ExerciseType get() = ExerciseType.fromCode(exercise)
    val isRom: Boolean get() = type == ExerciseType.ROM
}

/** Workout history as a JSON file in app storage. */
class HistoryStore(context: Context) {
    private val file = File(context.filesDir, "history.json")
    private val json = Json { ignoreUnknownKeys = true; encodeDefaults = true }
    private val _sets = MutableStateFlow(load())
    val sets: StateFlow<List<SetRecord>> = _sets.asStateFlow()

    private fun load(): List<SetRecord> = runCatching {
        if (file.exists()) json.decodeFromString<List<SetRecord>>(file.readText()) else emptyList()
    }.getOrDefault(emptyList()).sortedByDescending { it.startedAt }

    private fun persist() {
        val tmp = File(file.parentFile, "history.json.tmp")
        tmp.writeText(json.encodeToString(_sets.value))
        tmp.renameTo(file)
    }

    @Synchronized
    fun add(record: SetRecord) {
        _sets.update { (listOf(record) + it.filter { r -> r.id != record.id }).sortedByDescending { r -> r.startedAt } }
        persist()
    }

    @Synchronized
    fun delete(id: Long) {
        _sets.update { it.filter { r -> r.id != id } }
        persist()
    }

    @Synchronized
    fun clear() {
        _sets.value = emptyList()
        persist()
    }

    @Synchronized
    fun markSynced(id: Long) {
        _sets.update { list -> list.map { if (it.id == id) it.copy(synced = true) else it } }
        persist()
    }

    @Synchronized
    fun replaceAll(list: List<SetRecord>) {
        _sets.value = list.distinctBy { it.id }.sortedByDescending { it.startedAt }
        persist()
    }

    fun get(id: Long) = _sets.value.firstOrNull { it.id == id }
}

/** App-wide singletons. */
object AppGraph {
    lateinit var settings: SettingsStore
        private set
    lateinit var history: HistoryStore
        private set
    lateinit var account: AccountStore
        private set
    lateinit var plans: PlanStore
        private set

    /** A finished set that hasn't been saved (or discarded) yet. */
    var pending: SetRecord? = null

    /** Save a finished set on the phone, then to the account when signed in. */
    fun saveSet(rec: SetRecord) {
        history.add(rec)
        account.pushInBackground(rec)
    }

    fun deleteSet(rec: SetRecord) {
        history.delete(rec.id)
        account.deleteInBackground(rec)
    }

    fun clearAll() {
        history.clear()
        account.deleteCloudInBackground()
    }

    fun init(context: Context) {
        if (!::settings.isInitialized) {
            settings = SettingsStore(context.applicationContext)
            history = HistoryStore(context.applicationContext)
            plans = PlanStore(context.applicationContext)
            account = AccountStore(context.applicationContext)
            account.syncInBackground()
        }
    }
}
