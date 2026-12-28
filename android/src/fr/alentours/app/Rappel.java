package fr.alentours.app;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.util.Log;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Les avis du ciel, seulement si la personne les a demandés : passages de la station spatiale (calculés par le site), et aurores possibles (prévision de la NOAA, lue toutes les 6 heures). */
public final class Rappel extends BroadcastReceiver {
  private static final String CANAL = "ciel";
  private static final int MAX = 12;

  private static SharedPreferences reglages(Context c) { return c.getSharedPreferences("rappels", Context.MODE_PRIVATE); }

  /** Remplace tous les rappels prévus. Un tableau vide les arrête. Chaque rappel : { quand (millisecondes), titre, texte }. */
  static void prevoir(Context c, String liste) {
    reglages(c).edit().putString("liste", liste).apply();
    poser(c, liste);
  }

  private static void poser(Context c, String liste) {
    AlarmManager m = c.getSystemService(AlarmManager.class);
    JSONArray l;
    try {
      l = new JSONArray(liste);
    } catch (JSONException e) {
      l = new JSONArray();
    }
    for (int i = 0; i < MAX; i++) {
      JSONObject x = l.optJSONObject(i);
      Intent v = new Intent(c, Rappel.class).setAction("rappel" + i);
      if (x != null) v.putExtra("titre", x.optString("titre")).putExtra("texte", x.optString("texte"));
      PendingIntent p = PendingIntent.getBroadcast(c, i, v, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
      m.cancel(p);
      if (x != null && x.optLong("quand") > System.currentTimeMillis()) m.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, x.optLong("quand"), p);
    }
  }

  /** Niveau d'activité à partir duquel prévenir (0 : jamais). */
  static void aurores(Context c, int seuil) { reglages(c).edit().putInt("aurores", seuil).apply(); }

  static void regarderAurores(Context c) {
    SharedPreferences r = reglages(c);
    int seuil = r.getInt("aurores", 0);
    long t = System.currentTimeMillis();
    if (seuil == 0 || t - r.getLong("aurore_dite", 0) < 20 * 3600000L) return;
    try {
      HttpURLConnection h = (HttpURLConnection) new URL("https://services.swpc.noaa.gov/products/noaa-planetary-k-index-forecast.json").openConnection();
      h.setConnectTimeout(10000);
      h.setReadTimeout(10000);
      ByteArrayOutputStream s = new ByteArrayOutputStream();
      try (InputStream e = h.getInputStream()) {
        byte[] b = new byte[8192];
        for (int n; (n = e.read(b)) > 0 && s.size() < 500000;) s.write(b, 0, n);
      } finally {
        h.disconnect();
      }
      double fort = plusFort(new JSONArray(s.toString(StandardCharsets.UTF_8.name())), t);
      Log.i("Alentours", "aurores : " + fort + " sur " + seuil);
      if (fort < seuil) return;
      r.edit().putLong("aurore_dite", t).apply();
      avertir(c, 60, "Aurore boréale possible cette nuit", "Regarde vers le nord, loin des lumières, si le ciel est dégagé.");
    } catch (Exception e) {
      Log.w("Alentours", "aurores : pas de réponse");
    }
  }

  /** La plus forte activité annoncée pour les 18 heures à venir. */
  private static double plusFort(JSONArray l, long t) {
    double fort = 0;
    for (int i = 0; i < l.length(); i++) {
      JSONObject x = l.optJSONObject(i);
      if (x == null) continue;
      long q = LocalDateTime.parse(x.optString("time_tag").replace(' ', 'T').substring(0, 19)).toInstant(ZoneOffset.UTC).toEpochMilli();
      if (q > t - 3 * 3600000L && q < t + 18 * 3600000L) fort = Math.max(fort, x.optDouble("kp", 0));
    }
    return fort;
  }

  private static void avertir(Context c, int numero, String titre, String texte) {
    NotificationManager m = c.getSystemService(NotificationManager.class);
    m.createNotificationChannel(new NotificationChannel(CANAL, "Avis du ciel", NotificationManager.IMPORTANCE_HIGH));
    PendingIntent ouvrir = PendingIntent.getActivity(c, 0, new Intent(c, Accueil.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_IMMUTABLE);
    m.notify(numero, new Notification.Builder(c, CANAL).setSmallIcon(R.drawable.repere).setContentTitle(titre).setContentText(texte).setStyle(new Notification.BigTextStyle().bigText(texte)).setAutoCancel(true).setContentIntent(ouvrir).build());
    Log.i("Alentours", "rappel donné");
  }

  @Override public void onReceive(Context c, Intent i) {
    String a = String.valueOf(i.getAction());
    if (a.startsWith("rappel")) avertir(c, 50, i.getStringExtra("titre"), i.getStringExtra("texte"));
    else if (Intent.ACTION_BOOT_COMPLETED.equals(a) || Intent.ACTION_MY_PACKAGE_REPLACED.equals(a)) poser(c, reglages(c).getString("liste", "[]")); // Android oublie les rappels quand il redémarre
  }
}
