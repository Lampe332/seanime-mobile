// Herkunft: Aniyomi source-api/src/commonMain/kotlin/eu/kanade/tachiyomi/source/model/SChapterImpl.kt, Commit 97414446b8a95994c72dd33c41c971a89d4d25b8
// Lizenz: Apache-2.0 (licenses/aniyomi-LICENSE.txt)
// geändert: memo nach Mihon SChapterImpl.kt (Commit 824efae44a98910e7000b860d79bba7617068da3)
@file:Suppress("PropertyName")

package eu.kanade.tachiyomi.source.model

import kotlinx.serialization.json.JsonObject
import mihon.core.common.extensions.EMPTY

class SChapterImpl : SChapter {

    override lateinit var url: String

    override lateinit var name: String

    override var date_upload: Long = 0

    override var chapter_number: Float = -1f

    override var scanlator: String? = null

    override var memo: JsonObject = JsonObject.EMPTY
}
