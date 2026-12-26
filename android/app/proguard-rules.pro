# What R8 must not remove or rename in release builds (minifyEnabled in build.gradle).
# Capacitor (:capacitor-android) and the Firebase and Play libraries bring rules of their own.

# Readable crash reports: the Crashlytics plugin and the Play bundle carry the mapping file.
-keepattributes SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile

# Called from the web app by method name.
-keepattributes *Annotation*,JavascriptInterface
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}

# Google Play purchases: a Cordova plugin, created from its class name in config.xml.
-keep class cc.fovea.** { *; }
-keep class * extends org.apache.cordova.CordovaPlugin { *; }

# Google sign-in: Credential Manager finds its Play services provider by class name.
-if class androidx.credentials.CredentialManager
-keep class androidx.credentials.playservices.** { *; }

# The authentication plugin refers to Facebook sign-in, which Orbit doesn't include.
-dontwarn com.facebook.**
