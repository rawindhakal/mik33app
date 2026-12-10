package tech.s3vya.mig33_app

import android.content.Context
import android.media.AudioAttributes
import android.media.SoundPool
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

class MainActivity : FlutterActivity() {
    private var pool: SoundPool? = null

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        val attributes = AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_GAME)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build()
        val soundPool = SoundPool.Builder().setMaxStreams(4).setAudioAttributes(attributes).build()
        pool = soundPool
        // R.raw references also keep these files through resource shrinking.
        val sounds = mapOf(
            "bet" to R.raw.mig_bet,
            "card" to R.raw.mig_card,
            "start" to R.raw.mig_start,
            "turn" to R.raw.mig_turn,
            "tick" to R.raw.mig_tick,
            "win" to R.raw.mig_win,
            "lose" to R.raw.mig_lose,
            "message" to R.raw.mig_message,
            "notify" to R.raw.mig_notify,
        ).mapValues { soundPool.load(this, it.value, 1) }

        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "mig33/fx").setMethodCallHandler { call, result ->
            when (call.method) {
                "play" -> {
                    sounds[call.arguments as? String]?.let { soundPool.play(it, 1f, 1f, 1, 0, 1f) }
                    result.success(null)
                }
                "vibrate" -> {
                    vibrate((call.arguments as? List<*>).orEmpty().mapNotNull { (it as? Number)?.toLong() })
                    result.success(null)
                }
                else -> result.notImplemented()
            }
        }
    }

    @Suppress("DEPRECATION")
    private fun vibrate(pattern: List<Long>) {
        val vibrator = getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator ?: return
        if (pattern.isEmpty() || !vibrator.hasVibrator()) return
        val timings = (listOf(0L) + pattern).toLongArray() // starts with the pause before the first buzz
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            vibrator.vibrate(VibrationEffect.createWaveform(timings, -1))
        } else {
            vibrator.vibrate(timings, -1)
        }
    }

    override fun onDestroy() {
        pool?.release()
        pool = null
        super.onDestroy()
    }
}
