package com.formpulse.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavHostController
import androidx.navigation.NavType
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import androidx.navigation.navArgument
import com.formpulse.app.SystemBars
import com.formpulse.app.data.AppGraph
import com.formpulse.app.ui.screens.AnalyzeScreen
import com.formpulse.app.ui.screens.HistoryScreen
import com.formpulse.app.ui.screens.PermissionScreen
import com.formpulse.app.ui.screens.PlanEditorScreen
import com.formpulse.app.ui.screens.PlansScreen
import com.formpulse.app.ui.screens.WorkoutScreen
import com.formpulse.app.ui.screens.ProfileScreen
import com.formpulse.app.ui.screens.ProgressScreen
import com.formpulse.app.ui.screens.SessionScreen
import com.formpulse.app.ui.screens.SettingsScreen
import com.formpulse.app.ui.screens.SignInScreen
import com.formpulse.app.ui.screens.SummaryScreen
import com.formpulse.app.ui.screens.TrainScreen
import com.formpulse.app.ui.screens.WelcomeScreen
import com.formpulse.app.ui.theme.Fp
import com.formpulse.app.ui.theme.FormPulseTheme
import com.formpulse.engine.ExerciseType

object Routes {
    const val WELCOME = "welcome"
    const val PERMISSION = "permission"
    const val SIGNIN = "signin"
    const val MAIN = "main"
    const val SETTINGS = "settings"
    const val ANALYZE = "analyze"
    /** null = auto-detect the exercise from the movement. */
    fun session(t: ExerciseType?) = "session/${t?.name ?: "AUTO"}"
    fun summary(id: Long) = "summary/$id"
    fun workout(planId: String) = "workout/$planId"
    fun planEdit(planId: String?) = "plan/${planId ?: "new"}"
    const val PENDING = -1L
}

@Composable
fun AppNav(startOnboarding: Boolean) {
    val nav = rememberNavController()
    NavHost(nav, startDestination = if (startOnboarding) Routes.WELCOME else Routes.MAIN) {
        composable(Routes.WELCOME) {
            WelcomeScreen(
                onStart = { nav.navigate(Routes.PERMISSION) },
                onSignIn = { nav.navigate(Routes.SIGNIN) },
            )
        }
        composable(Routes.PERMISSION) {
            PermissionScreen(
                onBack = { nav.popBackStack() },
                onDone = { finishOnboarding(nav, Routes.MAIN) },
                onVideo = { finishOnboarding(nav, Routes.ANALYZE) },
            )
        }
        composable(Routes.SIGNIN) {
            val leave = {
                if (AppGraph.settings.state.value.onboarded) nav.popBackStack() else finishOnboarding(nav, Routes.MAIN)
                Unit
            }
            SignInScreen(onDone = leave, onSkip = leave)
        }
        composable(Routes.MAIN) { MainTabs(nav) }
        composable(Routes.SETTINGS) { SettingsScreen(onBack = { nav.popBackStack() }) }
        composable(Routes.ANALYZE) {
            AnalyzeScreen(
                onBack = { nav.popBackStack() },
                onResult = { nav.navigate(Routes.summary(Routes.PENDING)) { popUpTo(Routes.ANALYZE) { inclusive = true } } },
            )
        }
        composable(
            "session/{type}",
            arguments = listOf(navArgument("type") { type = NavType.StringType }),
        ) { entry ->
            val arg = entry.arguments?.getString("type")
            val type = if (arg == "AUTO") null else runCatching { ExerciseType.valueOf(arg!!) }.getOrDefault(ExerciseType.SQUAT)
            val settings by AppGraph.settings.state.collectAsStateWithLifecycle()
            FormPulseTheme(settings.theme, forceDark = true) {
                SystemBars()
                Box(Modifier.fillMaxSize().background(Fp.c.bg)) {
                    SessionScreen(
                        routeType = type,
                        onClose = { nav.popBackStack() },
                        onFinished = {
                            nav.navigate(Routes.summary(Routes.PENDING)) { popUpTo("session/{type}") { inclusive = true } }
                        },
                    )
                }
            }
        }
        composable("plan/{id}", arguments = listOf(navArgument("id") { type = NavType.StringType })) { entry ->
            val id = entry.arguments?.getString("id")?.takeIf { it != "new" }
            PlanEditorScreen(
                planId = id,
                onBack = { nav.popBackStack() },
                onSaved = { saved, start ->
                    nav.popBackStack()
                    if (start) nav.navigate(Routes.workout(saved))
                },
            )
        }
        composable("workout/{id}", arguments = listOf(navArgument("id") { type = NavType.StringType })) { entry ->
            val id = entry.arguments?.getString("id") ?: ""
            val settings by AppGraph.settings.state.collectAsStateWithLifecycle()
            FormPulseTheme(settings.theme, forceDark = true) {
                SystemBars()
                Box(Modifier.fillMaxSize().background(Fp.c.bg)) {
                    WorkoutScreen(
                        planId = id,
                        onExit = { nav.popBackStack() },
                        onOpenSet = { nav.navigate(Routes.summary(it)) },
                    )
                }
            }
        }
        composable(
            "summary/{id}",
            arguments = listOf(navArgument("id") { type = NavType.LongType }),
        ) { entry ->
            val id = entry.arguments?.getLong("id") ?: Routes.PENDING
            SummaryScreen(
                id = id,
                onBack = { nav.popBackStack() },
                onNextSet = { t -> nav.navigate(Routes.session(t)) { popUpTo("summary/{id}") { inclusive = true } } },
            )
        }
    }
}

private fun finishOnboarding(nav: NavHostController, dest: String) {
    AppGraph.settings.update { it.copy(onboarded = true) }
    nav.navigate(dest) { popUpTo(0) { inclusive = true } }
    if (dest == Routes.ANALYZE) {
        // Keep Train underneath so back from Analyze lands somewhere useful.
        nav.navigate(Routes.MAIN) { popUpTo(0) { inclusive = true } }
        nav.navigate(Routes.ANALYZE)
    }
}

@Composable
fun MainTabs(nav: NavHostController) {
    var tab by rememberSaveable { mutableStateOf(Tab.TRAIN) }
    Column(Modifier.fillMaxSize().background(Fp.c.bg)) {
        Box(Modifier.weight(1f)) {
            when (tab) {
                Tab.TRAIN -> TrainScreen(
                    onStart = { nav.navigate(Routes.session(it)) },
                    onSettings = { nav.navigate(Routes.SETTINGS) },
                    onAnalyze = { nav.navigate(Routes.ANALYZE) },
                )
                Tab.PLANS -> PlansScreen(
                    onStart = { nav.navigate(Routes.workout(it)) },
                    onEdit = { nav.navigate(Routes.planEdit(it)) },
                    onNew = { nav.navigate(Routes.planEdit(null)) },
                )
                Tab.HISTORY -> HistoryScreen(onOpen = { nav.navigate(Routes.summary(it)) })
                Tab.PROGRESS -> ProgressScreen(
                    onLive = { tab = Tab.TRAIN },
                    onAnalyze = { nav.navigate(Routes.ANALYZE) },
                )
                Tab.PROFILE -> ProfileScreen(
                    onSettings = { nav.navigate(Routes.SETTINGS) },
                    onSignIn = { nav.navigate(Routes.SIGNIN) },
                )
            }
        }
        BottomNav(tab) { tab = it }
    }
}
