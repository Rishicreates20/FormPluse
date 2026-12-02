package com.formpulse.app.ui.screens

import android.Manifest
import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import android.content.pm.PackageManager
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Icon
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import kotlinx.coroutines.launch
import com.formpulse.app.data.AppGraph
import com.formpulse.app.ui.Banner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.formpulse.app.ui.Segmented
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import com.formpulse.app.ui.CardShape
import com.formpulse.app.ui.CircleIconButton
import com.formpulse.app.ui.FpCard
import com.formpulse.app.ui.FpIcons
import com.formpulse.app.ui.Logo
import com.formpulse.app.ui.OutlineButton
import com.formpulse.app.ui.PrimaryButton
import com.formpulse.app.ui.theme.Fp
import com.formpulse.app.ui.theme.FpType

@Composable
private fun PageDots(index: Int, count: Int = 4) {
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.Center) {
        repeat(count) { i ->
            Box(
                Modifier.padding(horizontal = 3.dp).height(6.dp).width(if (i == index) 24.dp else 6.dp)
                    .clip(RoundedCornerShape(3.dp)).background(if (i == index) Fp.c.accent else Fp.c.line),
            )
        }
    }
}

@Composable
private fun CheckLine(text: String) {
    Row(Modifier.padding(vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
        Icon(FpIcons.Check, null, tint = Fp.c.accentText, modifier = Modifier.size(16.dp))
        Spacer(Modifier.width(10.dp))
        Text(text, style = FpType.small.copy(fontSize = 14.sp), color = Fp.c.text2)
    }
}

/** Hero illustration: a stick figure mid-squat with a "Reps" badge. */
@Composable
private fun HeroFigure(modifier: Modifier = Modifier) {
    val c = Fp.c
    Box(modifier.clip(CardShape).background(c.surface).border(1.dp, c.line, CardShape)) {
        Canvas(Modifier.fillMaxSize().padding(20.dp)) {
            val w = size.width; val h = size.height
            val sw = 4.dp.toPx()
            val head = Offset(w * 0.5f, h * 0.18f)
            val shoulder = Offset(w * 0.5f, h * 0.32f)
            val hip = Offset(w * 0.46f, h * 0.6f)
            val knee = Offset(w * 0.58f, h * 0.74f)
            val ankle = Offset(w * 0.5f, h * 0.95f)
            val hand = Offset(w * 0.66f, h * 0.4f)
            drawCircle(c.accent, h * 0.07f, head, style = Stroke(sw))
            for ((a, b) in listOf(shoulder to hip, hip to knee, knee to ankle, shoulder to hand)) {
                drawLine(c.accent, a, b, sw, StrokeCap.Round)
            }
            for (p in listOf(shoulder, hip, knee, ankle)) {
                drawCircle(c.surface, 6.dp.toPx(), p); drawCircle(c.accent, 6.dp.toPx(), p, style = Stroke(3.dp.toPx()))
            }
        }
        Column(
            Modifier.align(Alignment.TopEnd).padding(14.dp).clip(RoundedCornerShape(10.dp)).background(c.bg).padding(horizontal = 12.dp, vertical = 8.dp),
        ) {
            Text("Reps", style = FpType.small, color = c.muted)
            Text("8", fontSize = 22.sp, fontWeight = FontWeight.Bold, color = c.accentText)
        }
    }
}

@Composable
fun WelcomeScreen(onStart: () -> Unit, onSignIn: () -> Unit) {
    val c = Fp.c
    Column(Modifier.fillMaxSize().systemBarsPadding().padding(horizontal = 16.dp)) {
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState())) {
            Spacer(Modifier.height(16.dp))
            Logo()
            Spacer(Modifier.height(20.dp))
            HeroFigure(Modifier.fillMaxWidth().height(220.dp))
            Spacer(Modifier.height(24.dp))
            Text("A coach that counts every rep and checks your form.", style = FpType.display, color = c.text)
            Spacer(Modifier.height(12.dp))
            Text(
                "Prop your phone up, start a set, and FormPulse tracks your joints in real time. You get live cues and a breakdown when you finish.",
                style = FpType.body, color = c.text2,
            )
            Spacer(Modifier.height(16.dp))
            CheckLine("Squat, push-up, curl, lunge, shoulder press")
            CheckLine("Spoken cues so you don't need to look")
            CheckLine("Everything runs on your phone")
        }
        PageDots(0)
        Spacer(Modifier.height(16.dp))
        PrimaryButton("Get started", onClick = onStart)
        Text(
            "I already have an account",
            modifier = Modifier.fillMaxWidth().clickable(onClick = onSignIn).padding(16.dp),
            textAlign = TextAlign.Center, color = c.text2, style = FpType.body,
        )
    }
}

@Composable
private fun InfoCard(icon: ImageVector, title: String, body: String) {
    FpCard(Modifier.fillMaxWidth().padding(bottom = 10.dp)) {
        Row {
            Icon(icon, null, tint = Fp.c.accentText, modifier = Modifier.size(20.dp))
            Spacer(Modifier.width(12.dp))
            Column {
                Text(title, style = FpType.label, color = Fp.c.text)
                Text(body, style = FpType.small, color = Fp.c.text2)
            }
        }
    }
}

@Composable
fun PermissionScreen(onBack: () -> Unit, onDone: () -> Unit, onVideo: () -> Unit) {
    val c = Fp.c
    val context = LocalContext.current
    var denied by remember { mutableStateOf(false) }
    val launcher = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) onDone() else denied = true
    }
    Column(Modifier.fillMaxSize().systemBarsPadding().padding(horizontal = 16.dp)) {
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState())) {
            Spacer(Modifier.height(12.dp))
            CircleIconButton(FpIcons.Back, size = 36.dp, onClick = onBack)
            Spacer(Modifier.height(20.dp))
            Box(
                Modifier.clip(RoundedCornerShape(16.dp)).background(c.sel).padding(horizontal = 18.dp, vertical = 10.dp),
            ) { Icon(FpIcons.Camera, null, tint = c.accentText, modifier = Modifier.size(28.dp)) }
            Spacer(Modifier.height(20.dp))
            Text("FormPulse needs your camera to see your movement", style = FpType.display, color = c.text)
            Spacer(Modifier.height(12.dp))
            Text(
                "We find 33 points on your body in each frame and turn them into joint angles. That's how reps get counted and form gets checked.",
                style = FpType.body, color = c.text2,
            )
            Spacer(Modifier.height(20.dp))
            InfoCard(FpIcons.Lock, "Video stays on this phone", "Frames are processed on the device and never uploaded.")
            InfoCard(FpIcons.Lines, "Only numbers are saved", "Rep counts, angles and faults. No images or clips.")
            InfoCard(FpIcons.Clock, "On only during a set", "The camera turns off when you end the set.")
            if (denied) {
                Text(
                    "Camera access was declined. You can allow it later in Android Settings, or analyze a saved video instead.",
                    style = FpType.small, color = c.faultText, modifier = Modifier.padding(top = 6.dp),
                )
            }
        }
        PageDots(1)
        Spacer(Modifier.height(16.dp))
        PrimaryButton(if (denied) "Continue without camera" else "Allow camera") {
            val granted = ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED
            if (granted || denied) onDone() else launcher.launch(Manifest.permission.CAMERA)
        }
        Text(
            "Analyze a saved video instead",
            modifier = Modifier.fillMaxWidth().clickable(onClick = onVideo).padding(16.dp),
            textAlign = TextAlign.Center, color = c.text2, style = FpType.body,
        )
    }
}

@Composable
fun SignInScreen(onDone: () -> Unit, onSkip: () -> Unit) {
    val c = Fp.c
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    var mode by remember { mutableStateOf(SignInMode.SIGN_IN) }
    val create = mode == SignInMode.CREATE
    var name by remember { mutableStateOf("") }
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var show by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var info by remember { mutableStateOf<String?>(null) }
    var finished by remember { mutableStateOf(false) }
    fun finish() { if (!finished) { finished = true; onDone() } }
    // Google sign-in and email links finish in MainActivity; leave once the session lands.
    val session by AppGraph.account.session.collectAsStateWithLifecycle()
    val linkError by AppGraph.account.authError.collectAsStateWithLifecycle()
    LaunchedEffect(session) { if (session != null && !busy) finish() }
    val fieldColors = OutlinedTextFieldDefaults.colors(
        focusedContainerColor = c.surface, unfocusedContainerColor = c.surface,
        focusedBorderColor = c.active, unfocusedBorderColor = c.line,
        focusedTextColor = c.text, unfocusedTextColor = c.text, cursorColor = c.text,
    )
    val fieldShape = RoundedCornerShape(8.dp)
    fun google() {
        error = null; info = null
        AppGraph.account.clearAuthError()
        try {
            context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(AppGraph.account.googleSignInUrl())))
        } catch (e: ActivityNotFoundException) {
            error = "No browser found to open Google sign-in."
        }
    }
    fun submit() {
        error = null; info = null
        AppGraph.account.clearAuthError()
        if (!email.contains("@")) { error = "Enter your email address."; return }
        if (mode == SignInMode.LINK) {
            busy = true
            scope.launch {
                try {
                    AppGraph.account.sendMagicLink(email)
                    info = "We sent a sign-in link to $email. Open it on this phone and you'll come straight back here."
                } catch (e: Exception) {
                    error = e.message ?: "Something went wrong. Try again."
                } finally {
                    busy = false
                }
            }
            return
        }
        if (password.length < 6) { error = "Passwords need at least 6 characters."; return }
        busy = true
        scope.launch {
            try {
                val acct = AppGraph.account
                if (create) {
                    if (name.isNotBlank()) AppGraph.settings.update { it.copy(name = name.trim()) }
                    val ready = acct.signUp(email, password, name)
                    if (!ready) {
                        info = "Check your inbox to confirm your email, then sign in here."
                        mode = SignInMode.SIGN_IN
                        return@launch
                    }
                } else {
                    acct.signIn(email, password)
                }
                runCatching { acct.syncNow() }
                finish()
            } catch (e: Exception) {
                error = e.message ?: "Something went wrong. Try again."
            } finally {
                busy = false
            }
        }
    }
    Column(Modifier.fillMaxSize().systemBarsPadding().imePadding().verticalScroll(rememberScrollState()).padding(horizontal = 16.dp)) {
        Spacer(Modifier.height(16.dp))
        Logo()
        Spacer(Modifier.height(32.dp))
        Text(if (create) "Create account" else "Sign in", style = FpType.title, color = c.text)
        Spacer(Modifier.height(8.dp))
        Text(
            "Save every set to your FormPulse account and see the same history on this phone and on the web.",
            style = FpType.body, color = c.text2,
        )
        Spacer(Modifier.height(20.dp))
        OutlineButton("Continue with Google", Modifier.fillMaxWidth(), onClick = { google() })
        Spacer(Modifier.height(16.dp))
        Text("OR USE EMAIL", style = FpType.section, color = c.muted, textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth())
        Spacer(Modifier.height(16.dp))
        Segmented(
            listOf(SignInMode.SIGN_IN to "Sign in", SignInMode.CREATE to "Create", SignInMode.LINK to "Email link"), mode,
        ) { mode = it; error = null; info = null }
        Spacer(Modifier.height(20.dp))
        if (create) {
            FieldLabel("Name (optional)")
            OutlinedTextField(name, { name = it }, Modifier.fillMaxWidth(), singleLine = true, shape = fieldShape, colors = fieldColors)
            Spacer(Modifier.height(14.dp))
        }
        FieldLabel("Email")
        OutlinedTextField(
            email, { email = it }, Modifier.fillMaxWidth(), singleLine = true,
            placeholder = { Text("you@example.com", color = c.muted) }, shape = fieldShape, colors = fieldColors,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email),
        )
        if (mode != SignInMode.LINK) {
            Spacer(Modifier.height(14.dp))
            FieldLabel("Password")
            OutlinedTextField(
                password, { password = it }, Modifier.fillMaxWidth(), singleLine = true, shape = fieldShape, colors = fieldColors,
                visualTransformation = if (show) VisualTransformation.None else PasswordVisualTransformation(),
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
                trailingIcon = {
                    Text((if (show) "Hide" else "Show").uppercase(), style = FpType.cta, color = c.text2,
                        modifier = Modifier.clickable { show = !show }.padding(horizontal = 14.dp))
                },
            )
        }
        if (mode == SignInMode.SIGN_IN) {
            Text("Forgot password?", color = c.text2, style = FpType.data, textAlign = TextAlign.End,
                modifier = Modifier.fillMaxWidth().clickable {
                    error = null; info = null
                    if (!email.contains("@")) { error = "Enter your email first, then tap Forgot password."; return@clickable }
                    scope.launch {
                        try {
                            AppGraph.account.sendPasswordReset(email)
                            info = "We sent a reset link to $email. Set a new password there, then sign in here."
                        } catch (e: Exception) { error = e.message }
                    }
                }.padding(vertical = 12.dp))
        } else {
            Spacer(Modifier.height(16.dp))
        }
        PrimaryButton(
            when {
                busy -> "Please wait…"
                mode == SignInMode.CREATE -> "Create account"
                mode == SignInMode.LINK -> "Send link"
                else -> "Sign in"
            },
            enabled = !busy,
        ) { submit() }
        (error ?: linkError)?.let { Spacer(Modifier.height(12.dp)); Banner(it, fault = true) }
        info?.let { Spacer(Modifier.height(12.dp)); Banner(it, fault = false) }
        Spacer(Modifier.height(24.dp))
        Text("Train without an account · sets stay on this phone", color = c.text2, style = FpType.data,
            textDecoration = TextDecoration.Underline, textAlign = TextAlign.Center,
            modifier = Modifier.fillMaxWidth().clickable(onClick = onSkip).padding(12.dp))
        Spacer(Modifier.height(16.dp))
    }
}

@Composable
private fun FieldLabel(text: String) {
    Text(text.uppercase(), style = FpType.section, color = Fp.c.text2, modifier = Modifier.padding(bottom = 6.dp))
}

private enum class SignInMode { SIGN_IN, CREATE, LINK }
