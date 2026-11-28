// Test extension for the Aniyomi self test (docs: Seanime_Aniyomi_Erweiterungen_Plan.md 10.5 Lauf 0.5), built on its own
// like ../host: gradlew -p modules/core-aniyomi/test-extension --no-daemon testExtensionApk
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

rootProject.name = "test-extension"
