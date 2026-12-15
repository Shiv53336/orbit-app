package com.minionlabs.orbit;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Draw under the status and navigation bars on every Android version; the
        // web app pads itself with the safe-area insets (SystemBars, insetsHandling "css").
        EdgeToEdge.enable(this);
        super.onCreate(savedInstanceState);
    }
}
