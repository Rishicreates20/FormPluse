package com.formpulse.app

import android.app.Activity
import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalView
import androidx.core.view.WindowCompat
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.formpulse.app.data.AppGraph
import com.formpulse.app.ui.AppNav
import com.formpulse.app.ui.theme.Fp
import com.formpulse.app.ui.theme.FormPulseTheme

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        AppGraph.init(this)
        if (savedInstanceState == null) handleLink(intent)
        enableEdgeToEdge()
        setContent {
            val settings by AppGraph.settings.state.collectAsStateWithLifecycle()
            FormPulseTheme(settings.theme) {
                SystemBars()
                Box(Modifier.fillMaxSize().background(Fp.c.bg)) {
                    AppNav(startOnboarding = !settings.onboarded)
                }
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handleLink(intent)
    }

    /** Google sign-in and email links return here as formpulse://auth-callback. */
    private fun handleLink(intent: Intent?) {
        val uri = intent?.data ?: return
        if (AppGraph.account.isAuthCallback(uri)) {
            AppGraph.account.handleAuthCallback(uri)
            setIntent(Intent(intent).setData(null))
        }
    }
}

/** Light or dark status-bar icons to match the current theme. */
@Composable
fun SystemBars() {
    val view = LocalView.current
    val dark = Fp.c.dark
    if (!view.isInEditMode) {
        SideEffect {
            val window = (view.context as Activity).window
            WindowCompat.getInsetsController(window, view).apply {
                isAppearanceLightStatusBars = !dark
                isAppearanceLightNavigationBars = !dark
            }
        }
    }
}
