// Test manga extension for the Aniyomi self test (docs: Seanime_Aniyomi_Erweiterungen_Plan.md 11.6), built on its own
// like ../host: gradlew -p modules/core-aniyomi/test-extension-manga --no-daemon testExtensionMangaApk
pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}

rootProject.name = "test-extension-manga"
