package fr.alentours.app;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.util.Log;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.webkit.GeolocationPermissions;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.atomic.AtomicReference;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONException;
import org.json.JSONObject;

/** L'écran de l'application : le site Alentours en plein écran. Le contenu suit donc le site ; l'application elle-même se met à jour par MiseAJour. */
public final class Accueil extends Activity {
  static final String SITE = "https://tiranno06.github.io/alentours/";
  private static final int FICHIERS = 1, POSITION = 2, BALADE = 3, MARCHE = 4, AVIS = 5, CAMERA = 6;
  private static final String LIEU = "fr.alentours.app.LIEU";
  static Accueil visible;
  private FrameLayout cadre;
  private WebView vue;
  private ValueCallback<Uri[]> choix;
  private GeolocationPermissions.Callback position;
  private String origine;
  private AlertDialog question;
  private Pont pont;
  private String aVeiller;
  private PermissionRequest camera;
  private final AtomicReference<String> arrive = new AtomicReference<>();

  @Override protected void onCreate(Bundle etat) {
    super.onCreate(etat);
    cadre = new FrameLayout(this);
    cadre.setBackgroundColor(Color.rgb(3, 5, 9));
    cadre.setOnApplyWindowInsetsListener((v, i) -> { // ne rien cacher sous la caméra, la barre du bas ou le clavier
      android.graphics.Insets b = i.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
      v.setPadding(b.left, b.top, b.right, b.bottom);
      return WindowInsets.CONSUMED;
    });
    setContentView(cadre);
    preparerRetour();
    ouvrir(etat);
    if (etat == null) accueillir(getIntent());
    Veille.programmer(this);
  }

  private void ouvrir(Bundle etat) {
    vue = new WebView(this);
    vue.setBackgroundColor(Color.rgb(3, 5, 9));
    vue.setOverScrollMode(View.OVER_SCROLL_NEVER);
    WebSettings r = vue.getSettings();
    r.setJavaScriptEnabled(true);
    r.setDomStorageEnabled(true);
    r.setGeolocationEnabled(true);
    r.setAllowFileAccess(false);
    r.setAllowContentAccess(false);
    r.setTextZoom(100);
    if (pont == null) pont = new Pont(this);
    vue.addJavascriptInterface(pont, "AppAlentours");
    vue.setWebViewClient(new Page());
    vue.setWebChromeClient(new Demandes());
    cadre.addView(vue, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
    if (etat == null || vue.restoreState(etat) == null) vue.loadUrl(SITE);
  }

  private void preparerRetour() {
    if (android.os.Build.VERSION.SDK_INT >= 33) getOnBackInvokedDispatcher().registerOnBackInvokedCallback(0, this::retour);
  }

  private void retour() {
    if (vue != null && vue.canGoBack()) vue.goBack();
    else moveTaskToBack(true); // l'application reste prête : elle rouvre là où on l'a laissée
  }

  @SuppressWarnings("deprecation") // seule façon sur Android 12
  @Override public void onBackPressed() { retour(); }

  @Override protected void onResume() {
    super.onResume();
    visible = this;
    vue.onResume();
    MiseAJour.chercher(this, false);
  }

  @Override protected void onPause() {
    vue.onPause();
    super.onPause();
  }

  @Override protected void onStop() {
    super.onStop();
    if (visible == this) visible = null;
    if (!isChangingConfigurations()) MiseAJour.enSilence(getApplicationContext());
  }

  @Override protected void onSaveInstanceState(Bundle etat) {
    super.onSaveInstanceState(etat);
    vue.saveState(etat);
  }

  @Override protected void onDestroy() {
    if (question != null) question.dismiss();
    pont.fermer();
    vue.destroy();
    super.onDestroy();
  }

  /** Une nouvelle version est arrivée : la proposer (la première fois, Android veut un accord). */
  void proposer() {
    if (isFinishing() || (question != null && question.isShowing())) return;
    boolean permis = getPackageManager().canRequestPackageInstalls();
    question = new AlertDialog.Builder(this)
      .setTitle("Nouvelle version prête")
      .setMessage(permis ? "Alentours va se fermer un instant, puis tu pourras la rouvrir. Tes lieux et tes photos sont gardés."
        : "Pour se mettre à jour toute seule, Alentours a besoin de ton accord, une seule fois. Sur l'écran suivant, active « Autoriser cette source », puis reviens ici.")
      .setPositiveButton(permis ? "Installer" : "Continuer", (d, w) -> {
        if (permis) MiseAJour.accepter(getApplicationContext());
        else startActivity(new Intent(android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName())));
      })
      .setNegativeButton("Plus tard", (d, w) -> MiseAJour.plusTard(this))
      .create();
    question.show();
  }

  void dire(String mot) { Toast.makeText(this, mot, Toast.LENGTH_LONG).show(); }

  // ── ce qui arrive d'une autre application, d'un avis ou du widget ──
  static Intent versLieu(android.content.Context c, JSONObject lieu) { return new Intent(c, Accueil.class).setAction(LIEU).putExtra(LIEU, lieu.toString()).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK); }

  @Override protected void onNewIntent(Intent i) {
    super.onNewIntent(i);
    setIntent(i);
    accueillir(i);
  }

  private void accueillir(Intent i) {
    if (i == null || (i.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return;
    try {
      if (LIEU.equals(i.getAction())) {
        recu(new JSONObject().put("lieu", new JSONObject(String.valueOf(i.getStringExtra(LIEU)))));
        return;
      }
      CharSequence t = Intent.ACTION_SEND.equals(i.getAction()) ? i.getCharSequenceExtra(Intent.EXTRA_TEXT) : Intent.ACTION_VIEW.equals(i.getAction()) ? i.getDataString() : null;
      if (t == null) return;
      String texte = t.toString().substring(0, Math.min(t.length(), 3000));
      new Thread(() -> {
        try {
          recu(new JSONObject().put("texte", texte + suivre(texte)));
        } catch (JSONException e) {
          Log.w("Alentours", "partage illisible");
        }
      }).start();
    } catch (JSONException e) {
      Log.w("Alentours", "lieu illisible");
    }
  }

  /** Un lien court de Google Maps ne dit pas où est le lieu : demander l'adresse complète, sans ouvrir la page. */
  private static String suivre(String texte) {
    Matcher m = Pattern.compile("https://maps\\.app\\.goo\\.gl/[\\w?=&-]+").matcher(texte);
    if (!m.find()) return "";
    try {
      HttpURLConnection h = (HttpURLConnection) new URL(m.group()).openConnection();
      h.setInstanceFollowRedirects(false);
      h.setConnectTimeout(6000);
      h.setReadTimeout(6000);
      String suite = h.getHeaderField("Location");
      h.disconnect();
      return suite == null ? "" : "\n" + suite;
    } catch (Exception e) {
      return ""; // le nom du lieu suffira peut-être
    }
  }

  private void recu(JSONObject x) {
    arrive.set(x.toString());
    signaler("recu", "");
  }

  String prendre() {
    String x = arrive.getAndSet(null);
    return x == null ? "" : x;
  }

  /** Prévient la page, si elle est là. */
  void signaler(String quoi, String detail) {
    runOnUiThread(() -> {
      if (!isDestroyed()) vue.evaluateJavascript("dispatchEvent(new CustomEvent('" + quoi + "',{detail:'" + detail + "'}))", null);
    });
  }

  // ── alerte pendant une balade ──
  void veiller(String lieux) {
    aVeiller = lieux;
    List<String> p = new ArrayList<>();
    if (!permis(Manifest.permission.ACCESS_FINE_LOCATION)) p.addAll(List.of(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION));
    if (android.os.Build.VERSION.SDK_INT >= 33 && !permis(Manifest.permission.POST_NOTIFICATIONS)) p.add(Manifest.permission.POST_NOTIFICATIONS);
    if (p.isEmpty()) partir();
    else requestPermissions(p.toArray(new String[0]), BALADE);
  }

  private boolean permis(String p) { return checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED; }

  private void partir() {
    String lieux = aVeiller;
    aVeiller = null;
    if (lieux == null) return;
    if (!permis(Manifest.permission.ACCESS_FINE_LOCATION)) {
      signaler("veille", "position"); // à 2 km près, être averti à 300 m n'a pas de sens
      return;
    }
    if (!getSystemService(android.app.NotificationManager.class).areNotificationsEnabled()) {
      signaler("veille", "avis");
      return;
    }
    try {
      Balade.demarrer(this, lieux);
    } catch (Exception e) {
      Log.w("Alentours", "balade : " + e.getMessage());
      signaler("veille", "echec");
    }
  }

  // ── marche enregistrée ──
  void marcher() {
    if (!permis(Manifest.permission.ACCESS_FINE_LOCATION)) {
      List<String> p = new ArrayList<>(List.of(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION));
      if (android.os.Build.VERSION.SDK_INT >= 33) p.add(Manifest.permission.POST_NOTIFICATIONS); // la marche reste visible tout du long
      requestPermissions(p.toArray(new String[0]), MARCHE);
    } else commencerMarche();
  }

  private void commencerMarche() {
    try {
      if (!permis(Manifest.permission.ACCESS_FINE_LOCATION)) signaler("marche", "position");
      else Marche.demarrer(this);
    } catch (Exception e) {
      Log.w("Alentours", "marche : " + e.getMessage());
      signaler("marche", "echec");
    }
  }

  // ── avis du ciel et impression ──
  void demanderAvis() {
    if (android.os.Build.VERSION.SDK_INT >= 33 && !permis(Manifest.permission.POST_NOTIFICATIONS)) requestPermissions(new String[] {Manifest.permission.POST_NOTIFICATIONS}, AVIS);
    else repondreAvis();
  }

  private void repondreAvis() { signaler("avis", getSystemService(android.app.NotificationManager.class).areNotificationsEnabled() ? "oui" : "non"); }

  void imprimer(String titre) {
    getSystemService(android.print.PrintManager.class).print(titre, vue.createPrintDocumentAdapter(titre), new android.print.PrintAttributes.Builder().setMediaSize(android.print.PrintAttributes.MediaSize.ISO_A4).build());
  }

  private final class Page extends WebViewClient {
    @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest d) {
      String u = d.getUrl().toString();
      if (u.startsWith(SITE) || u.startsWith("blob:")) return false;
      try { // tout le reste (Wikipédia, itinéraire…) s'ouvre dans la bonne application
        if ("https".equals(d.getUrl().getScheme())) startActivity(new Intent(Intent.ACTION_VIEW, d.getUrl()));
      } catch (ActivityNotFoundException e) {
        dire("Aucune application ne peut ouvrir ce lien.");
      }
      return true;
    }

    @Override public void onReceivedError(WebView v, WebResourceRequest d, WebResourceError e) {
      if (!d.isForMainFrame()) return;
      Log.w("Alentours", "page : " + e.getErrorCode() + " " + e.getDescription()); // la page d'attente réessaie toutes les 5 secondes
      v.loadDataWithBaseURL(null, "<meta name=viewport content='width=device-width'><meta http-equiv=refresh content='5;url=" + SITE + "'><body style='background:#030509;color:#e8eef5;font:18px sans-serif;display:grid;place-content:center;height:90vh;text-align:center;margin:24px'>"
        + "<p>Pas de connexion à internet.<br>Nouvel essai dans un instant…</p><p><a style='color:#9fd0ff' href='" + SITE + "'>Réessayer</a></p>", "text/html", "utf-8", null);
    }

    @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) { // mémoire pleine : rouvrir au lieu de planter
      cadre.removeView(v);
      v.destroy();
      ouvrir(null);
      return true;
    }
  }

  private final class Demandes extends WebChromeClient {
    @Override public void onPermissionRequest(PermissionRequest d) { // l'appareil photo, pour refaire une photo ancienne ; jamais le micro
      String o = d.getOrigin().toString();
      if (!SITE.startsWith(o.endsWith("/") ? o : o + "/") || d.getResources().length != 1 || !PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(d.getResources()[0])) d.deny();
      else if (permis(Manifest.permission.CAMERA)) d.grant(d.getResources());
      else {
        camera = d;
        requestPermissions(new String[] {Manifest.permission.CAMERA}, CAMERA);
      }
    }

    @Override public void onPermissionRequestCanceled(PermissionRequest d) { camera = null; }

    @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> suite, FileChooserParams p) {
      if (choix != null) choix.onReceiveValue(null);
      choix = suite;
      try {
        Intent i = p.createIntent();
        if (p.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE) i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
        String[] t = p.getAcceptTypes();
        if (t.length > 0 && t[0].contains("json")) i.setType("*/*"); // beaucoup d'applications ne reconnaissent pas ce type de fichier
        startActivityForResult(i, FICHIERS);
        return true;
      } catch (ActivityNotFoundException e) {
        choix = null;
        return false;
      }
    }

    @Override public void onGeolocationPermissionsShowPrompt(String o, GeolocationPermissions.Callback suite) {
      if (!SITE.startsWith(o.endsWith("/") ? o : o + "/")) {
        suite.invoke(o, false, false);
        return;
      }
      if (checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED) {
        suite.invoke(o, true, false);
        return;
      }
      origine = o;
      position = suite;
      requestPermissions(new String[] {Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION}, POSITION);
    }
  }

  @Override public void onRequestPermissionsResult(int n, String[] noms, int[] r) {
    if (n == BALADE) partir();
    if (n == MARCHE) commencerMarche();
    if (n == AVIS) repondreAvis();
    if (n == CAMERA && camera != null) {
      if (permis(Manifest.permission.CAMERA)) camera.grant(camera.getResources());
      else camera.deny();
      camera = null;
    }
    if (n != POSITION || position == null) return;
    position.invoke(origine, checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED, false);
    position = null;
  }

  @Override protected void onActivityResult(int n, int r, Intent d) {
    if (n != FICHIERS || choix == null) return;
    Uri[] u = null;
    if (r == RESULT_OK && d != null) {
      if (d.getClipData() != null) {
        u = new Uri[d.getClipData().getItemCount()];
        for (int i = 0; i < u.length; i++) u[i] = d.getClipData().getItemAt(i).getUri();
      } else if (d.getData() != null) u = new Uri[] {d.getData()};
    }
    choix.onReceiveValue(u);
    choix = null;
  }
}
