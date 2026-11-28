// Herkunft: Aniyomi source-api/src/commonMain/kotlin/eu/kanade/tachiyomi/animesource/model/AnimesPage.kt, Commit 97414446b8a95994c72dd33c41c971a89d4d25b8
// Lizenz: Apache-2.0 (licenses/aniyomi-LICENSE.txt)
package eu.kanade.tachiyomi.animesource.model

class AnimesPage(val animes: List<SAnime>, val hasNextPage: Boolean) {

    @Deprecated("AnimesPage is now a regular class")
    operator fun component1(): List<SAnime> = animes

    @Deprecated("AnimesPage is now a regular class")
    operator fun component2(): Boolean = hasNextPage

    @Deprecated("AnimesPage is now a regular class")
    fun copy(
        animes: List<SAnime> = this.animes,
        hasNextPage: Boolean = this.hasNextPage,
    ): AnimesPage = AnimesPage(
        animes = animes,
        hasNextPage = hasNextPage,
    )
}
