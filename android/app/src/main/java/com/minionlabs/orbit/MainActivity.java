package com.minionlabs.orbit;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // super.onCreate first: BridgeActivity swaps the launch theme for AppTheme.NoActionBar there.
        // Touching the window before that builds it with the launch theme, which leaves a title bar
        // ("Orbit") with the launch image squashed into it above every screen.
        super.onCreate(savedInstanceState);
        // Draw under the status and navigation bars on every Android version; the
        // web app pads itself with the safe-area insets (SystemBars, insetsHandling "css").
        EdgeToEdge.enable(this);
    }
}
