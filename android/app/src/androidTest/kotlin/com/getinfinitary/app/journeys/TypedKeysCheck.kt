package com.getinfinitary.app.journeys

import android.text.InputType
import android.view.inputmethod.EditorInfo
import android.widget.EditText
import androidx.activity.ComponentActivity
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.uiautomator.By
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

/**
 * The emulator's keyboard leaves the keys a journey types as they were sent. `scripts/android-journeys.ts` runs this
 * before the first journey on every emulator and stops there when it fails, so it is no part of
 * `scripts/android-test-plan.ts`.
 *
 * Intent: `FoldJourney` typed "kept through the fold" and its message box read "k PT through the fold" (INF-14965).
 * `input text` arrives as a physical keyboard's keys, whose words Gboard corrects unless the runner's setting stops it.
 * A system image whose Gboard names that setting another way would correct them again.
 *
 * Fixture: a text field with the message box's input type, with no app screen and no test home. Gboard corrects only once
 * its language model has loaded, up to 5 seconds after its process starts, so the words wait until it has run that long,
 * and then not every time, so they go in on several lines. Gboard learns a word typed a few times and leaves it alone,
 * so the field asks it not to learn. Completion: the last line's last word, which no space or Enter follows, so Gboard
 * has settled every word before it.
 */
@RunWith(AndroidJUnit4::class)
class TypedKeysCheck : KeyboardJourney() {
    @Test fun typedKeysStayAsSent() {
        lateinit var field: EditText
        ActivityScenario.launch(ComponentActivity::class.java).use { screen ->
            screen.onActivity {
                field = EditText(it).apply {
                    inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE or InputType.TYPE_TEXT_FLAG_AUTO_CORRECT
                    imeOptions = EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING
                }
                it.setContentView(field)
            }
            tapRedrawn(By.clazz("android.widget.EditText"))
            assertTrue("The keyboard never came up", CardNodes.waitUntil(WAIT_MS) { imeUp() })
            assertTrue("The keyboard never ran for $MODEL_LOAD_S seconds", CardNodes.waitUntil(WAIT_MS) { keyboardRanFor() >= MODEL_LOAD_S })

            fun read(): String {
                var words = ""
                screen.onActivity { words = field.text.toString() }
                return words
            }
            fun wrong(send: () -> Unit): List<String> = (1..20).mapNotNull {
                screen.onActivity { field.setText("") }
                send()
                CardNodes.waitUntil(5_000) { read().let { it.lines().size == TIMES && it.endsWith(WORDS.substringAfterLast(' ')) } }
                read().takeIf { it != SENT }?.replace("\n", " | ")
            }
            val waits = wrong { typeKeys(SENT, ::read) }
            val atOnce = wrong {
                device.executeShellCommand("input keyevent 123")
                SENT.split("\n").forEachIndexed { index, line ->
                    if (index > 0) device.executeShellCommand("input keyevent 66")
                    device.executeShellCommand("input text ${line.replace(" ", "%s")}")
                }
            }
            throw AssertionError("DIAGNOSTIC waiting for each new line: ${waits.size} of 20 wrong $waits; sending at once: ${atOnce.size} of 20 wrong $atOnce")
        }
    }

    /** How long the keyboard's process has run, in seconds, from `ps`'s `[[days-]hours:]minutes:seconds`. */
    private fun keyboardRanFor(): Int {
        val keyboard = device.executeShellCommand("settings get secure default_input_method").trim().substringBefore('/')
        val row = device.executeShellCommand("ps -A -o ETIME,NAME").lines().map { it.trim() }.first { it.endsWith(" $keyboard") }
        return row.substringBefore(' ').split(':', '-').reversed().zip(listOf(1, 60, 3_600, 86_400)).sumOf { (count, seconds) -> count.toInt() * seconds }
    }

    private companion object {
        const val WORDS = "recieve teh mesage"
        const val TIMES = 8
        const val MODEL_LOAD_S = 5
        val SENT = List(TIMES) { WORDS }.joinToString("\n")
    }
}
