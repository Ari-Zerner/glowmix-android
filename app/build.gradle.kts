plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}
android {
    namespace = "com.arizerner.glowmix"
    compileSdk = 36
    defaultConfig {
        applicationId = "com.arizerner.glowmix"
        minSdk = 29
        targetSdk = 36
        versionCode = (System.getenv("VERSION_CODE") ?: "1").toInt()
        versionName = System.getenv("VERSION_NAME") ?: "0.1"
    }
    buildTypes { release { isMinifyEnabled = false; signingConfig = null } }   // the box signs releases; the key never leaves it
    sourceSets["main"].assets.srcDirs("../web")   // the same page that runs in browsers
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
    kotlinOptions { jvmTarget = "17" }
}
dependencies {
    implementation("androidx.webkit:webkit:1.12.1")
}
