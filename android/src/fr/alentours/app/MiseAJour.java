package fr.alentours.app;

import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import java.io.File;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Set;
import org.json.JSONObject;

/**
 * L'application se met à jour elle-même depuis le site : application/version.json dit le numéro, application/alentours.apk est le fichier.
 * Rien n'est installé si le nom, le numéro ou la signature ne sont pas ceux attendus ; Android vérifie la signature de son côté aussi.
 * L'accord est demandé une seule fois ; ensuite les mises à jour se posent seules quand l'application n'est plus à l'écran.
 */
public final class MiseAJour extends BroadcastReceiver {
  private static final String ETAT = "fr.alentours.app.INSTALLATION", J = "Alentours";
  private static final long MINUTE = 60000L;

  private static SharedPreferences notes(Context c) { return c.getSharedPreferences("maj", Context.MODE_PRIVATE); }
  private static File fichier(Context c) { return new File(c.getFilesDir(), "nouvelle.apk"); }

  /** À chaque retour dans l'application, au plus toutes les 10 minutes. */
  static void chercher(Context c, boolean force) {
    Context a = c.getApplicationContext();
    boolean tot = System.currentTimeMillis() - notes(a).getLong("vu", 0) < 10 * MINUTE;
    new Thread(() -> {
      if (force || !tot) regarder(a);
      if (!prete(a) || seule(a) || System.currentTimeMillis() < notes(a).getLong("tard", 0)) return;
      new Handler(Looper.getMainLooper()).post(() -> {
        if (Accueil.visible != null) Accueil.visible.proposer();
      });
    }).start();
  }

  static void plusTard(Context c) { notes(c).edit().putLong("tard", System.currentTimeMillis() + 24 * 60 * MINUTE).apply(); }

  /** Lit le numéro en ligne et prend le fichier s'il est plus récent. À appeler hors de l'écran (réseau). */
  static synchronized void regarder(Context c) {
    try {
      byte[] b;
      try (InputStream s = lire("application/version.json?t=" + System.currentTimeMillis())) {
        b = s.readAllBytes();
      }
      notes(c).edit().putLong("vu", System.currentTimeMillis()).apply();
      long n = new JSONObject(new String(b, StandardCharsets.UTF_8)).getLong("numero");
      if (n <= numero(c) || (prete(c) && numeroDe(c) >= n)) return;
      File t = new File(c.getCacheDir(), "recue.apk");
      try (InputStream s = lire("application/alentours.apk?n=" + n)) {
        Files.copy(s, t.toPath(), StandardCopyOption.REPLACE_EXISTING);
      }
      if (!bonne(c, t)) {
        t.delete();
        Log.w(J, "version refusée");
        return;
      }
      Files.move(t.toPath(), fichier(c).toPath(), StandardCopyOption.REPLACE_EXISTING);
      Log.i(J, "version prête : " + n);
    } catch (Exception e) {
      Log.w(J, "mise à jour : " + e.getMessage()); // nouvel essai à la prochaine ouverture
    }
  }

  private static InputStream lire(String nom) throws Exception {
    HttpURLConnection h = (HttpURLConnection) new URL(Accueil.SITE + nom).openConnection();
    h.setConnectTimeout(15000);
    h.setReadTimeout(30000);
    h.setUseCaches(false);
    if (h.getResponseCode() != 200) throw new java.io.IOException("réponse " + h.getResponseCode());
    return h.getInputStream();
  }

  private static long numero(Context c) throws PackageManager.NameNotFoundException { return c.getPackageManager().getPackageInfo(c.getPackageName(), 0).getLongVersionCode(); }

  private static long numeroDe(Context c) {
    PackageInfo i = c.getPackageManager().getPackageArchiveInfo(fichier(c).getPath(), 0);
    return i == null ? 0 : i.getLongVersionCode();
  }

  private static boolean prete(Context c) {
    try {
      if (!fichier(c).exists()) return false;
      if (bonne(c, fichier(c))) return true;
    } catch (Exception e) {
      Log.w(J, "fichier illisible");
    }
    fichier(c).delete(); // déjà installée, ou abîmée
    return false;
  }

  private static boolean bonne(Context c, File f) throws Exception {
    PackageManager m = c.getPackageManager();
    PackageInfo n = m.getPackageArchiveInfo(f.getPath(), PackageManager.GET_SIGNING_CERTIFICATES), a = m.getPackageInfo(c.getPackageName(), PackageManager.GET_SIGNING_CERTIFICATES);
    return n != null && c.getPackageName().equals(n.packageName) && n.getLongVersionCode() > a.getLongVersionCode() && n.signingInfo != null && signatures(n).equals(signatures(a));
  }

  private static Set<Signature> signatures(PackageInfo p) { return new HashSet<>(Arrays.asList(p.signingInfo.getApkContentsSigners())); }

  /** Vrai si l'application peut se remplacer sans rien demander : l'accord est donné, et Android n'a pas réclamé de confirmation la dernière fois. */
  private static boolean seule(Context c) { return !notes(c).getBoolean("demander", false) && c.getPackageManager().canRequestPackageInstalls(); }

  static void enSilence(Context c) {
    new Thread(() -> {
      if (Accueil.visible == null && prete(c) && seule(c)) installer(c);
    }).start();
  }

  /** Installation demandée à l'écran : la prochaine pourra de nouveau se faire en silence. */
  static void accepter(Context c) {
    notes(c).edit().remove("demander").apply();
    installer(c);
  }

  static void installer(Context c) {
    new Thread(() -> {
      try {
        poser(c);
      } catch (Exception e) {
        Log.w(J, "installation : " + e.getMessage());
        dire("La mise à jour n'a pas pu être posée.");
      }
    }).start();
  }

  private static synchronized void poser(Context c) throws Exception {
    if (!prete(c)) return;
    File f = fichier(c);
    PackageInstaller pi = c.getPackageManager().getPackageInstaller();
    for (PackageInstaller.SessionInfo s : pi.getMySessions()) pi.abandonSession(s.getSessionId()); // un essai resté sans réponse
    PackageInstaller.SessionParams p = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
    p.setAppPackageName(c.getPackageName());
    p.setSize(f.length());
    p.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
    int id = pi.createSession(p);
    try (PackageInstaller.Session s = pi.openSession(id)) {
      try (OutputStream o = s.openWrite("alentours", 0, f.length())) {
        Files.copy(f.toPath(), o);
        s.fsync(o);
      }
      s.commit(PendingIntent.getBroadcast(c, id, new Intent(c, MiseAJour.class).setAction(ETAT), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_MUTABLE).getIntentSender());
    }
  }

  private static void dire(String s) {
    new Handler(Looper.getMainLooper()).post(() -> {
      if (Accueil.visible != null) Accueil.visible.dire(s);
    });
  }

  @SuppressWarnings("deprecation") // la nouvelle écriture n'existe pas sur Android 12
  @Override public void onReceive(Context c, Intent i) {
    if (!ETAT.equals(i.getAction())) return;
    int e = i.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
    if (e == PackageInstaller.STATUS_SUCCESS) return;
    if (e == PackageInstaller.STATUS_PENDING_USER_ACTION) {
      Intent oui = i.getParcelableExtra(Intent.EXTRA_INTENT);
      if (Accueil.visible != null && oui != null) {
        Accueil.visible.startActivity(oui);
      } else {
        Log.i(J, "Android veut une confirmation");
        notes(c).edit().putBoolean("demander", true).apply();
      } // la question sera posée à la prochaine ouverture
      return;
    }
    Log.w(J, "refus d'Android : " + e + " " + i.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE));
    if (e != PackageInstaller.STATUS_FAILURE_ABORTED) dire(e == PackageInstaller.STATUS_FAILURE_BLOCKED ? "Ton téléphone a bloqué la mise à jour : regarde dans Réglages, Sécurité, « Blocage automatique »."
      : e == PackageInstaller.STATUS_FAILURE_STORAGE ? "Pas assez de place sur le téléphone." : "La mise à jour n'a pas pu être posée.");
  }
}
