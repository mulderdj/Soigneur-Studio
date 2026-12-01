package app.soigneur.studio;

import android.graphics.Rect;
import android.os.Build;
import android.view.DisplayCutout;
import android.view.View;
import android.view.WindowInsets;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Where the camera cutouts are, in CSS pixels of the window, so the page can
 * step aside for the hole itself instead of the whole band across the top.
 */
@CapacitorPlugin(name = "Cutout")
public class CutoutPlugin extends Plugin {

    @PluginMethod
    public void get(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            View view = getActivity().getWindow().getDecorView();
            float density = getActivity().getResources().getDisplayMetrics().density;
            JSArray rects = new JSArray();
            WindowInsets insets = view.getRootWindowInsets();
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P && insets != null) {
                DisplayCutout cutout = insets.getDisplayCutout();
                if (cutout != null) {
                    for (Rect r : cutout.getBoundingRects()) {
                        JSObject o = new JSObject();
                        o.put("left", r.left / density);
                        o.put("top", r.top / density);
                        o.put("right", r.right / density);
                        o.put("bottom", r.bottom / density);
                        rects.put(o);
                    }
                }
            }
            JSObject ret = new JSObject();
            ret.put("rects", rects);
            ret.put("width", view.getWidth() / density);
            ret.put("height", view.getHeight() / density);
            call.resolve(ret);
        });
    }
}
