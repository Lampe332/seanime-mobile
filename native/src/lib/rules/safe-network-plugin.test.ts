import { describe, expect, it } from "vitest"
// the config plugin is CommonJS (plugins/), tested here because vitest only runs src/**
import plugin from "../../../plugins/with-safe-network"

const { addSafeNetwork } = plugin as unknown as { addSafeNetwork: (src: string) => string }

// shape of the MainApplication.kt that expo prebuild (SDK 58) writes (templates/expo-template-bare-minimum, sdk-58)
const MAIN_APPLICATION = `package com.seanime.app.nativeapp

import android.app.Application
import android.content.res.Configuration

import com.facebook.react.ReactApplication
import com.facebook.react.ReactNativeApplicationEntryPoint.loadReactNative

class MainApplication : Application(), ReactApplication {

  override fun onCreate() {
    super.onCreate()
    DefaultNewArchitectureEntryPoint.releaseLevel = ReleaseLevel.STABLE
    loadReactNative(this)
    ApplicationLifecycleDispatcher.onApplicationCreate(this)
  }
}
`

const IMPORTS = [
    "com.facebook.react.modules.network.OkHttpClientFactory",
    "com.facebook.react.modules.network.OkHttpClientProvider",
    "okhttp3.Interceptor",
    "okhttp3.OkHttpClient",
    "java.io.IOException",
]

describe("with-safe-network", () => {
    it("builds one lazy client in the class and sets a factory that returns it right after super.onCreate()", () => {
        const out = addSafeNetwork(MAIN_APPLICATION)
        const mark = out.indexOf("// with-safe-network")
        const lazy = out.indexOf("  private val safeOkHttpClient: OkHttpClient by lazy {\n")
        const factory = out.indexOf("OkHttpClientProvider.setOkHttpClientFactory(object : OkHttpClientFactory {")
        expect(mark).toBeGreaterThan(out.indexOf("class MainApplication : Application(), ReactApplication {"))
        expect(lazy).toBeGreaterThan(mark)
        expect(lazy).toBeLessThan(out.indexOf("override fun onCreate()"))
        expect(factory).toBeGreaterThan(out.indexOf("super.onCreate()"))
        expect(factory).toBeLessThan(out.indexOf("loadReactNative(this)"))
        // the factory never builds: every createClient() gets the same client, so one Cache object owns http-cache
        expect(out).toContain("override fun createNewNetworkModuleClient(): OkHttpClient = safeOkHttpClient\n")
        expect(out.split("createClientBuilder(").length - 1).toBe(1)
        expect(out.split(".build()").length - 1).toBe(1)
        expect(out).toContain("OkHttpClientProvider.createClientBuilder(this@MainApplication)")
        // an application interceptor, so OkHttp's BridgeInterceptor (Host header) runs inside the try
        expect(out).toContain(".addInterceptor(Interceptor { chain ->")
        expect(out).not.toContain("addNetworkInterceptor")
        expect(out).toMatch(/\} catch \(e: IOException\) \{\n\s+throw e\n\s+\} catch \(e: RuntimeException\) \{/)
        expect(out).toContain("throw IOException(\"request failed: ${e.message}\", e)")
        // no global handler for uncaught exceptions (Planer, 28.11.)
        expect(out).not.toContain("setDefaultUncaughtExceptionHandler")
    })

    it("adds each import exactly once", () => {
        const out = addSafeNetwork(MAIN_APPLICATION)
        for (const name of IMPORTS) expect(out.split(`\nimport ${name}\n`).length - 1).toBe(1)
        const already = MAIN_APPLICATION.replace("import android.app.Application\n", "import android.app.Application\nimport okhttp3.OkHttpClient\n")
        expect(addSafeNetwork(already).split("\nimport okhttp3.OkHttpClient\n").length - 1).toBe(1)
    })

    it("is applied once", () => {
        const once = addSafeNetwork(MAIN_APPLICATION)
        expect(addSafeNetwork(once)).toBe(once)
        expect(once.split("// with-safe-network").length - 1).toBe(1)
    })

    it("refuses a MainApplication without super.onCreate()", () => {
        expect(() => addSafeNetwork(MAIN_APPLICATION.replace("    super.onCreate()\n", ""))).toThrow(/unexpected MainApplication/)
    })
})
