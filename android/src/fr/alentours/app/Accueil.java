package fr.alentours.app;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.provider.MediaStore;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.webkit.GeolocationPermissions;
import android.webkit.JavascriptInterface;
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
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/** L'écran de l'application : le site Alentours en plein écran. Le contenu suit donc le site ; l'application elle-même se met à jour par MiseAJour. */
public final class Accueil extends Activity {
  static final String SITE = "https://tiranno06.github.io/alentours/";
  private static final int FICHIERS = 1, POSITION = 2;
  static Accueil visible;
  private FrameLayout cadre;
  private WebView vue;
  private ValueCallback<Uri[]> choix;
  private GeolocationPermissions.Callback position;
  private String origine;
  private AlertDialog question;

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
    vue.addJavascriptInterface(new Pont(), "AppAlentours");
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
        if (permis) MiseAJour.installer(getApplicationContext());
        else startActivity(new Intent(android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName())));
      })
      .setNegativeButton("Plus tard", (d, w) -> MiseAJour.plusTard(this))
      .create();
    question.show();
  }

  void dire(String mot) { Toast.makeText(this, mot, Toast.LENGTH_LONG).show(); }

  /** Ce que le site peut demander à l'application : ranger la sauvegarde dans les Téléchargements. */
  private final class Pont {
    @JavascriptInterface public boolean enregistrer(String nom, String texte) {
      try {
        ContentValues v = new ContentValues();
        v.put(MediaStore.Downloads.DISPLAY_NAME, nom.replaceAll("[^\\w.-]", "_"));
        v.put(MediaStore.Downloads.MIME_TYPE, "application/json");
        Uri u = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
        try (OutputStream s = getContentResolver().openOutputStream(u)) {
          s.write(texte.getBytes(StandardCharsets.UTF_8));
        }
        return true;
      } catch (Exception e) {
        return false;
      }
    }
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
      android.util.Log.w("Alentours", "page : " + e.getErrorCode() + " " + e.getDescription()); // la page d'attente réessaie toutes les 5 secondes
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
