// Herkunft: Aniyomi source-api/src/androidMain/kotlin/eu/kanade/tachiyomi/util/RxExtension.kt, Commit 97414446b8a95994c72dd33c41c971a89d4d25b8
// Lizenz: Apache-2.0 (licenses/aniyomi-LICENSE.txt)
// geändert: androidMain-actual ohne commonMain-expect, Modifizierer actual entfernt
package eu.kanade.tachiyomi.util

import rx.Observable
import tachiyomi.core.common.util.lang.awaitSingle

suspend fun <T> Observable<T>.awaitSingle(): T = awaitSingle()
