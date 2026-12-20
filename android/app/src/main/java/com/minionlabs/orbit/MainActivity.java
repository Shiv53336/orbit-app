package com.minionlabs.orbit;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // Draw under the status and navigation bars on every Android version; the
        // web app pads itself with the safe-area insets (SystemBars, insetsHandling "css").
        // After super.onCreate: BridgeActivity swaps the splash theme for AppTheme.NoActionBar
        // there, and enabling edge-to-edge first built the window with the splash theme's
        // action bar (a dark "Orbit" bar with the stretched splash logo).
        EdgeToEdge.enable(this);
    }
}
