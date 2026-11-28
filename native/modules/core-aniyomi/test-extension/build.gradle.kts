import java.security.KeyStore
import java.security.MessageDigest
import org.jetbrains.kotlin.gradle.dsl.JvmTarget

// Neutral test extension for the Aniyomi self test (docs: Seanime_Aniyomi_Erweiterungen_Plan.md 10.5 Lauf 0.5).
// testExtensionApk writes build/dist/test-extension.apk and build/dist/test-extension.sha256 (certificate SHA-256)
// for ../test-server. The throwaway signing key lives in signing/ (git-ignored) and is created on the first build.
// -PtestVariant=v2 builds versionCode 2 (same key, update case); -PtestVariant=otherkey builds versionCode 3 signed with
// a second throwaway key signing/test-extension-other.jks (wrong signature case). Output: test-extension[-variant].apk/.sha256
val variant = (findProperty("testVariant") as String?) ?: "main"
require(variant in setOf("main", "v2", "otherkey")) { "testVariant must be main, v2 or otherkey" }
val outName = if (variant == "main") "test-extension" else "test-extension-$variant"
plugins {
    id("com.android.application") version "9.2.1"
    id("org.jetbrains.kotlin.android") version "2.4.0"
}

val keystoreFile = file(if (variant == "otherkey") "signing/test-extension-other.jks" else "signing/test-extension.jks")
val keystorePassword = "test-extension"
val keyAliasName = "test-extension"

if (!keystoreFile.exists()) {
    keystoreFile.parentFile.mkdirs()
    val exe = if (System.getProperty("os.name").startsWith("Windows")) "keytool.exe" else "keytool"
    val keytool = File(System.getProperty("java.home"), "bin/$exe")
    val process = ProcessBuilder(
        keytool.path, "-genkeypair", "-keystore", keystoreFile.path, "-storetype", "PKCS12",
        "-storepass", keystorePassword, "-keypass", keystorePassword, "-alias", keyAliasName,
        "-keyalg", "RSA", "-keysize", "2048", "-validity", "3650", "-dname", if (variant == "otherkey") "CN=Seanime Test Extension Other" else "CN=Seanime Test Extension",
    ).inheritIO().start()
    check(process.waitFor() == 0) { "keytool failed" }
}

android {
    namespace = "com.seanime.testextension"
    compileSdk = 37

    defaultConfig {
        applicationId = "com.seanime.testextension"
        minSdk = 24
        targetSdk = 36
        versionCode = when (variant) { "v2" -> 2; "otherkey" -> 3; else -> 1 }
        // Lib version 14 from the versionName prefix, as AnimeExtensionLoader reads it
        versionName = "14.$versionCode"
    }

    signingConfigs {
        create("test") {
            storeFile = keystoreFile
            storePassword = keystorePassword
            keyAlias = keyAliasName
            keyPassword = keystorePassword
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.getByName("test")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    buildFeatures {
        buildConfig = false
    }

    lint {
        checkReleaseBuilds = false
    }
}

kotlin {
    compilerOptions {
        jvmTarget.set(JvmTarget.JVM_17)
    }
}

dependencies {
    // Everything comes from the host process at run time, like in real extensions.
    compileOnly(files("../android/build/generated/aniyomi-host/api/aniyomi-host-api.jar"))
    compileOnly("org.jetbrains.kotlin:kotlin-stdlib:2.4.0")
    compileOnly("com.squareup.okhttp3:okhttp:5.4.0")
    compileOnly("org.jsoup:jsoup:1.22.2")
    compileOnly("androidx.preference:preference-ktx:1.2.1")
}

tasks.register("testExtensionApk") {
    dependsOn("assembleRelease")
    val apkDir = layout.buildDirectory.dir("outputs/apk/release")
    val dist = layout.buildDirectory.dir("dist")
    doLast {
        val apk = apkDir.get().asFile.listFiles { f -> f.extension == "apk" }?.singleOrNull()
            ?: error("no single release APK in ${apkDir.get().asFile}")
        val out = dist.get().asFile.apply { mkdirs() }
        apk.copyTo(File(out, "$outName.apk"), overwrite = true)
        val store = KeyStore.getInstance("PKCS12").apply {
            keystoreFile.inputStream().use { load(it, keystorePassword.toCharArray()) }
        }
        val cert = store.getCertificate(keyAliasName).encoded
        val fingerprint = MessageDigest.getInstance("SHA-256").digest(cert).joinToString("") { "%02x".format(it) }
        File(out, "$outName.sha256").writeText(fingerprint + "\n")
        println("$outName ${apk.length()} bytes, fingerprint $fingerprint")
    }
}
