package com.itkamianets.mysport;

import android.os.Bundle;
import android.view.View;
import androidx.activity.EdgeToEdge;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    private boolean lastImeVisible = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);

        View content = findViewById(android.R.id.content);
        if (content != null) {
            ViewCompat.setOnApplyWindowInsetsListener(content, (view, windowInsets) -> {
                boolean imeVisible = windowInsets.isVisible(WindowInsetsCompat.Type.ime());
                Insets bars = windowInsets.getInsets(
                    WindowInsetsCompat.Type.systemBars()
                        | WindowInsetsCompat.Type.displayCutout()
                        | WindowInsetsCompat.Type.ime()
                );
                view.setPadding(bars.left, bars.top, bars.right, bars.bottom);

                if (imeVisible != lastImeVisible) {
                    lastImeVisible = imeVisible;
                    view.post(() -> {
                        if (getBridge() != null && getBridge().getWebView() != null) {
                            String script = "document.documentElement.classList.toggle('keyboard-open',"
                                + imeVisible
                                + ");window.dispatchEvent(new CustomEvent('mysport-keyboard',{detail:{open:"
                                + imeVisible
                                + "}}));";
                            getBridge().getWebView().evaluateJavascript(script, null);
                        }
                    });
                }

                return WindowInsetsCompat.CONSUMED;
            });
        }
    }
}
