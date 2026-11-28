// Herkunft: Aniyomi source-api/src/commonMain/kotlin/eu/kanade/tachiyomi/source/model/SChapter.kt, Commit 97414446b8a95994c72dd33c41c971a89d4d25b8
// Lizenz: Apache-2.0 (licenses/aniyomi-LICENSE.txt)
@file:Suppress("PropertyName")

package eu.kanade.tachiyomi.source.model

import java.io.Serializable

interface SChapter : Serializable {

    var url: String

    var name: String

    var date_upload: Long

    var chapter_number: Float

    var scanlator: String?

    fun copyFrom(other: SChapter) {
        name = other.name
        url = other.url
        date_upload = other.date_upload
        chapter_number = other.chapter_number
        scanlator = other.scanlator
    }

    companion object {
        fun create(): SChapter {
            return SChapterImpl()
        }
    }
}
