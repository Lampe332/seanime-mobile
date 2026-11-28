// Herkunft: Aniyomi core/common/src/main/java/eu/kanade/tachiyomi/util/system/ToastExtensions.kt, Commit 97414446b8a95994c72dd33c41c971a89d4d25b8
// Lizenz: Apache-2.0 (licenses/aniyomi-LICENSE.txt)
// geändert: Überladung mit moko StringResource entfernt (kein i18n-Modul im Host)
package eu.kanade.tachiyomi.util.system

import android.content.Context
import android.widget.Toast


/**
 * Display a toast in this context.
 *
 * @param text the text to display.
 * @param duration the duration of the toast. Defaults to short.
 */
fun Context.toast(text: String?, duration: Int = Toast.LENGTH_SHORT, block: (Toast) -> Unit = {}): Toast {
    return Toast.makeText(applicationContext, text.orEmpty(), duration).also {
        block(it)
        it.show()
    }
}
