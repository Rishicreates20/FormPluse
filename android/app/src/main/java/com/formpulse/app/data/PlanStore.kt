package com.formpulse.app.data

import android.content.Context
import com.formpulse.engine.Plan
import com.formpulse.engine.Plans
import com.formpulse.engine.WorkoutRun
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import java.io.File

/**
 * The person's own workout plans and finished guided workouts, as JSON files in
 * app storage. Built-in plans live in [Plans.BUILT_IN]. When signed in, both
 * sync with the web app through AccountStore.
 */
class PlanStore(context: Context) {
    private val plansFile = File(context.filesDir, "plans.json")
    private val runsFile = File(context.filesDir, "workouts.json")
    private val json = Json { ignoreUnknownKeys = true; encodeDefaults = true }

    private val _custom = MutableStateFlow(read<List<Plan>>(plansFile) ?: emptyList())
    /** Every custom plan, archived (deleted) ones included so deletions sync. */
    val custom: StateFlow<List<Plan>> = _custom.asStateFlow()

    private val _runs = MutableStateFlow((read<List<WorkoutRun>>(runsFile) ?: emptyList()).sortedByDescending { it.startedAt })
    val runs: StateFlow<List<WorkoutRun>> = _runs.asStateFlow()

    private inline fun <reified T> read(f: File): T? =
        runCatching { if (f.exists()) json.decodeFromString<T>(f.readText()) else null }.getOrNull()

    private inline fun <reified T> write(f: File, value: T) {
        runCatching {
            val tmp = File(f.parentFile, f.name + ".tmp")
            tmp.writeText(json.encodeToString(value))
            tmp.renameTo(f)
        }
    }

    /** Your plans (newest edit first), then the built-in ones. */
    fun visible(custom: List<Plan> = _custom.value): List<Plan> =
        custom.filter { !it.archived }.sortedByDescending { it.updatedAt } + Plans.BUILT_IN

    fun find(id: String): Plan? = Plans.BUILT_IN.firstOrNull { it.id == id } ?: _custom.value.firstOrNull { it.id == id && !it.archived }

    @Synchronized
    fun upsert(plan: Plan) {
        _custom.value = listOf(plan) + _custom.value.filter { it.id != plan.id }
        write(plansFile, _custom.value)
    }

    @Synchronized
    fun replacePlans(list: List<Plan>) {
        _custom.value = list.distinctBy { it.id }
        write(plansFile, _custom.value)
    }

    @Synchronized
    fun saveRun(run: WorkoutRun) {
        _runs.value = (listOf(run) + _runs.value.filter { it.id != run.id }).sortedByDescending { it.startedAt }.take(200)
        write(runsFile, _runs.value)
    }

    @Synchronized
    fun replaceRuns(list: List<WorkoutRun>) {
        _runs.value = list.distinctBy { it.id }.sortedByDescending { it.startedAt }.take(200)
        write(runsFile, _runs.value)
    }
}
