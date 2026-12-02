package com.formpulse.app.session

import android.content.Context
import android.os.SystemClock
import android.speech.tts.TextToSpeech
import java.util.Locale

/** Spoken cues, throttled to one form cue every 3 s (rep counts always play). */
class Voice(context: Context) : AutoCloseable {
    private var ready = false
    private var lastCue = 0L
    private val tts = TextToSpeech(context.applicationContext) { status ->
        ready = status == TextToSpeech.SUCCESS
    }.also { t -> runCatching { t.language = Locale.getDefault() } }

    var enabled = true

    fun say(text: String, force: Boolean = false) {
        if (!enabled || !ready || text.isBlank()) return
        val now = SystemClock.elapsedRealtime()
        if (!force && now - lastCue < 3000) return
        if (!force) lastCue = now
        tts.speak(text, if (force) TextToSpeech.QUEUE_FLUSH else TextToSpeech.QUEUE_ADD, null, "fp$now")
    }

    override fun close() {
        runCatching { tts.stop(); tts.shutdown() }
    }
}
