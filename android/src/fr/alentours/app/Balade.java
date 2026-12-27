package fr.alentours.app;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.graphics.drawable.Icon;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.location.LocationRequest;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.SystemClock;
import android.util.Log;
import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.HashSet;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Pendant une balade, avertit quand un lieu est à moins de 300 m. Démarré par la personne, visible tout du long dans une notification,
 * arrêté par un bouton ou au bout de 4 heures. La position n'est lue que pendant ce temps et ne quitte jamais le téléphone.
 */
public final class Balade extends Service implements LocationListener {
  private static final String ARRET = "arret", SUIVI = "balade", LIEUX = "lieux";
  private static final long DUREE = 4 * 3600000L, ECART = 3 * 60000L;
  static volatile boolean active;
  private final Set<String> dits = new HashSet<>();
  private final Handler horloge = new Handler(Looper.getMainLooper());
  private JSONArray lieux = new JSONArray();
  private long debut, dernier;

  private static File fichier(Context c) { return new File(c.getFilesDir(), "balade.json"); }

  static void demarrer(Context c, String lieux) throws java.io.IOException {
    Files.write(fichier(c).toPath(), lieux.getBytes(StandardCharsets.UTF_8));
    c.startForegroundService(new Intent(c, Balade.class));
  }

  private static void dire(String etat) { if (Accueil.visible != null) Accueil.visible.signaler("veille", etat); }

  @Override public IBinder onBind(Intent i) { return null; }

  @Override public int onStartCommand(Intent i, int drapeaux, int n) {
    if (i != null && ARRET.equals(i.getAction())) {
      stopSelf();
      return START_NOT_STICKY;
    }
    NotificationManager m = getSystemService(NotificationManager.class);
    m.createNotificationChannel(new NotificationChannel(SUIVI, "Balade en cours", NotificationManager.IMPORTANCE_LOW));
    m.createNotificationChannel(new NotificationChannel(LIEUX, "Lieux tout proches", NotificationManager.IMPORTANCE_HIGH));
    PendingIntent arret = PendingIntent.getService(this, 0, new Intent(this, Balade.class).setAction(ARRET), PendingIntent.FLAG_IMMUTABLE);
    PendingIntent ouvrir = PendingIntent.getActivity(this, 0, new Intent(this, Accueil.class), PendingIntent.FLAG_IMMUTABLE);
    try {
      startForeground(1, new Notification.Builder(this, SUIVI).setSmallIcon(R.drawable.repere).setContentTitle("Balade en cours").setContentText("Je t'avertis à moins de 300 m d'un lieu.").setOngoing(true).setContentIntent(ouvrir)
        .addAction(new Notification.Action.Builder(Icon.createWithResource(this, R.drawable.repere), "Arrêter", arret).build()).build(), ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION);
      lieux = new JSONArray(new String(Files.readAllBytes(fichier(this).toPath()), StandardCharsets.UTF_8));
    } catch (Exception e) {
      Log.w("Alentours", "balade : " + e.getMessage());
      dire("echec");
      stopSelf();
      return START_NOT_STICKY;
    }
    debut = SystemClock.elapsedRealtime();
    horloge.removeCallbacksAndMessages(null);
    horloge.postDelayed(this::stopSelf, DUREE);
    LocationManager l = getSystemService(LocationManager.class);
    l.removeUpdates(this);
    if (checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED && checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) != PackageManager.PERMISSION_GRANTED) {
      stopSelf();
      return START_NOT_STICKY;
    }
    String source = l.hasProvider(LocationManager.FUSED_PROVIDER) ? LocationManager.FUSED_PROVIDER : LocationManager.GPS_PROVIDER;
    l.requestLocationUpdates(source, new LocationRequest.Builder(20000).setMinUpdateDistanceMeters(25).setQuality(LocationRequest.QUALITY_HIGH_ACCURACY).build(), getMainExecutor(), this); // précise : la position économe peut se tromper de plusieurs centaines de mètres
    active = true;
    dire("oui");
    Log.i("Alentours", "balade : " + lieux.length() + " lieux");
    return START_NOT_STICKY;
  }

  @Override public void onLocationChanged(Location p) {
    long t = SystemClock.elapsedRealtime();
    if (t - debut > DUREE) {
      stopSelf();
      return;
    }
    if (p.getAccuracy() > 400 || (dernier > 0 && t - dernier < ECART)) return; // position trop vague, ou avis trop rapprochés
    JSONObject choisi = null;
    float mieux = 300;
    float[] d = new float[2];
    for (int i = 0; i < lieux.length(); i++) {
      JSONObject x = lieux.optJSONObject(i);
      if (x == null || dits.contains(x.optString("id"))) continue;
      Location.distanceBetween(p.getLatitude(), p.getLongitude(), x.optDouble("la"), x.optDouble("lo"), d);
      if (d[0] < mieux) {
        mieux = d[0];
        choisi = x;
      }
    }
    if (choisi == null) return;
    dernier = t;
    dits.add(choisi.optString("id"));
    Location.distanceBetween(p.getLatitude(), p.getLongitude(), choisi.optDouble("la"), choisi.optDouble("lo"), d);
    String[] cotes = {"au nord", "au nord-est", "à l'est", "au sud-est", "au sud", "au sud-ouest", "à l'ouest", "au nord-ouest"};
    String ou = mieux < 40 ? "Tu y es" : "À " + Math.max(1, Math.round(mieux / 10)) * 10 + " m, " + cotes[Math.floorMod(Math.round(d[1] / 45), 8)], type = choisi.optString("type");
    PendingIntent fiche = PendingIntent.getActivity(this, 100 + dits.size(), Accueil.versLieu(this, choisi), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    getSystemService(NotificationManager.class).notify(100 + dits.size(), new Notification.Builder(this, LIEUX).setSmallIcon(R.drawable.repere).setContentTitle(choisi.optString("nom")).setContentText(ou + (type.isEmpty() ? "" : " · " + type)).setAutoCancel(true).setContentIntent(fiche).build());
    Log.i("Alentours", "balade : avis donné");
  }

  @Override public void onProviderDisabled(String s) { }
  @Override public void onProviderEnabled(String s) { }

  @Override public void onDestroy() {
    active = false;
    horloge.removeCallbacksAndMessages(null);
    getSystemService(LocationManager.class).removeUpdates(this);
    dire("non");
    super.onDestroy();
  }
}
