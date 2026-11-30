package ar.edu.nivi.app;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "NiviMaps")
public class NiviMapsPlugin extends Plugin {
    @PluginMethod
    public void openSearch(PluginCall call) {
        String query = call.getString("query");
        if (query == null || query.trim().isEmpty()) {
            call.reject("A Maps search query is required.");
            return;
        }

        var mapsIntent = new Intent(Intent.ACTION_VIEW, Uri.parse("geo:0,0?q=" + Uri.encode(query)))
                .setPackage("com.google.android.apps.maps");
        var webUrl = Uri.parse("https://www.google.com/maps/search/").buildUpon()
                .appendQueryParameter("api", "1")
                .appendQueryParameter("query", query + " cerca de mí")
                .build();
        getActivity().runOnUiThread(() -> {
            if (start(mapsIntent) || start(new Intent(Intent.ACTION_VIEW, webUrl))) {
                call.resolve();
            } else {
                call.reject("Google Maps could not be opened.");
            }
        });
    }

    private boolean start(Intent intent) {
        try {
            getActivity().startActivity(intent);
            return true;
        } catch (ActivityNotFoundException | SecurityException error) {
            return false;
        }
    }
}
