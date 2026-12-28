package fr.alentours.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.util.Log;
import android.view.View;
import android.widget.RemoteViews;
import java.io.File;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import org.json.JSONArray;
import org.json.JSONObject;

/** Widget de l'écran d'accueil : un beau lieu autour du dernier endroit regardé dans Alentours, un autre plusieurs fois par jour ou au toucher. */
public final class Vignette extends AppWidgetProvider {
  private static final String AUTRE = "fr.alentours.app.AUTRE";

  private static File fichier(Context c) { return new File(c.getFilesDir(), "widget.json"); }

  static synchronized void recevoir(Context c, String lieux) {
    try {
      JSONArray l = new JSONArray(lieux);
      Files.write(fichier(c).toPath(), l.toString().getBytes(StandardCharsets.UTF_8));
      Log.i("Alentours", "widget : " + l.length() + " lieux");
      c.getSharedPreferences("widget", Context.MODE_PRIVATE).edit().putInt("rang", 0).apply();
      int[] n = tous(c);
      if (n.length > 0) c.sendBroadcast(new Intent(c, Vignette.class).setAction(AppWidgetManager.ACTION_APPWIDGET_UPDATE).putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, n));
    } catch (Exception e) {
      Log.w("Alentours", "widget : " + e.getMessage());
    }
  }

  private static int[] tous(Context c) { return AppWidgetManager.getInstance(c).getAppWidgetIds(new ComponentName(c, Vignette.class)); }

  @Override public void onReceive(Context c, Intent i) {
    if (AUTRE.equals(i.getAction())) montrer(c);
    else super.onReceive(c, i);
  }

  @Override public void onUpdate(Context c, AppWidgetManager m, int[] n) { montrer(c); }

  private void montrer(Context c) {
    PendingResult fin = goAsync();
    new Thread(() -> {
      try {
        peindre(c);
      } catch (Exception e) {
        Log.w("Alentours", "widget : " + e.getMessage());
      } finally {
        fin.finish();
      }
    }).start();
  }

  private static synchronized void peindre(Context c) throws Exception {
    RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.vignette);
    JSONArray l = fichier(c).exists() ? new JSONArray(new String(Files.readAllBytes(fichier(c).toPath()), StandardCharsets.UTF_8)) : new JSONArray();
    if (l.length() == 0) {
      v.setTextViewText(R.id.nom, "Alentours");
      v.setTextViewText(R.id.detail, "Choisis un endroit dans l'application : ses plus beaux lieux viendront ici.");
      v.setViewVisibility(R.id.autre, View.GONE);
      v.setOnClickPendingIntent(R.id.cadre, PendingIntent.getActivity(c, 1, new Intent(c, Accueil.class), PendingIntent.FLAG_IMMUTABLE));
    } else {
      int rang = c.getSharedPreferences("widget", Context.MODE_PRIVATE).getInt("rang", 0);
      c.getSharedPreferences("widget", Context.MODE_PRIVATE).edit().putInt("rang", (rang + 1) % l.length()).apply();
      JSONObject x = l.getJSONObject(rang % l.length());
      v.setTextViewText(R.id.nom, x.optString("nom"));
      v.setTextViewText(R.id.detail, x.optString("detail"));
      v.setViewVisibility(R.id.autre, View.VISIBLE);
      v.setOnClickPendingIntent(R.id.cadre, PendingIntent.getActivity(c, 2, Accueil.versLieu(c, x), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT));
      v.setOnClickPendingIntent(R.id.autre, PendingIntent.getBroadcast(c, 0, new Intent(c, Vignette.class).setAction(AUTRE), PendingIntent.FLAG_IMMUTABLE));
      Bitmap b = photo(c, x.optString("photo"));
      if (b != null) v.setImageViewBitmap(R.id.photo, b);
      else v.setImageViewResource(R.id.photo, R.drawable.voile);
    }
    AppWidgetManager.getInstance(c).updateAppWidget(new ComponentName(c, Vignette.class), v);
  }

  private static Bitmap photo(Context c, String adresse) {
    if (!adresse.startsWith("https://commons.wikimedia.org/")) return null;
    File f = new File(c.getCacheDir(), "widget.jpg");
    try {
      HttpURLConnection h = (HttpURLConnection) new URL(adresse).openConnection();
      h.setConnectTimeout(4000);
      h.setReadTimeout(4000);
      h.setRequestProperty("User-Agent", "Alentours/1.0 (Android)");
      try (InputStream s = h.getInputStream()) {
        Files.copy(s, f.toPath(), StandardCopyOption.REPLACE_EXISTING);
      }
      BitmapFactory.Options o = new BitmapFactory.Options();
      o.inJustDecodeBounds = true;
      BitmapFactory.decodeFile(f.getPath(), o);
      o.inSampleSize = Math.max(1, Integer.highestOneBit(Math.max(1, Math.max(o.outWidth, o.outHeight) / 600)));
      o.inJustDecodeBounds = false;
      return BitmapFactory.decodeFile(f.getPath(), o);
    } catch (Exception e) {
      return null; // sans réseau, le nom suffit
    } finally {
      f.delete();
    }
  }
}
