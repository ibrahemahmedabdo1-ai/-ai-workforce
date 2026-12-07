package com.aiworkforce.app;
import android.app.Activity;
import android.os.Bundle;
import android.webkit.*;
import android.Manifest;
import android.content.pm.PackageManager;
import android.view.Window;
import android.graphics.Color;
import androidx.webkit.WebViewAssetLoader;
import androidx.webkit.WebViewClientCompat;
public class MainActivity extends Activity {
 private WebView webView; private PermissionRequest pendingAudioRequest;
 private static final int AUDIO_PERMISSION_REQUEST=1001;
 private WebViewAssetLoader assetLoader;
 @Override public void onCreate(Bundle savedInstanceState){
  super.onCreate(savedInstanceState);requestWindowFeature(Window.FEATURE_NO_TITLE);
  getWindow().setStatusBarColor(Color.rgb(8,14,25));getWindow().setNavigationBarColor(Color.rgb(8,14,25));
  assetLoader=new WebViewAssetLoader.Builder().addPathHandler("/assets/",new WebViewAssetLoader.AssetsPathHandler(this)).build();
  webView=new WebView(this);WebSettings settings=webView.getSettings();settings.setJavaScriptEnabled(true);settings.setDomStorageEnabled(true);settings.setAllowFileAccess(false);settings.setAllowContentAccess(false);
  webView.setWebViewClient(new WebViewClientCompat(){@Override public WebResourceResponse shouldInterceptRequest(WebView view,WebResourceRequest request){return assetLoader.shouldInterceptRequest(request.getUrl());}});
  webView.setWebChromeClient(new WebChromeClient(){@Override public void onPermissionRequest(PermissionRequest request){runOnUiThread(()->{
   String host=request.getOrigin()==null?"":request.getOrigin().getHost();boolean trusted="appassets.androidplatform.net".equalsIgnoreCase(host),audio=false;
   for(String resource:request.getResources())if(PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resource))audio=true;
   if(!trusted||!audio){request.deny();return;}
   if(checkSelfPermission(Manifest.permission.RECORD_AUDIO)==PackageManager.PERMISSION_GRANTED)request.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
   else{if(pendingAudioRequest!=null)pendingAudioRequest.deny();pendingAudioRequest=request;requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO},AUDIO_PERMISSION_REQUEST);}
  });}@Override public void onPermissionRequestCanceled(PermissionRequest request){if(pendingAudioRequest==request)pendingAudioRequest=null;}});
  setContentView(webView);webView.loadUrl("https://appassets.androidplatform.net/assets/public/index.html");
 }
 @Override public void onRequestPermissionsResult(int requestCode,String[] permissions,int[] grantResults){super.onRequestPermissionsResult(requestCode,permissions,grantResults);if(requestCode!=AUDIO_PERMISSION_REQUEST||pendingAudioRequest==null)return;PermissionRequest request=pendingAudioRequest;pendingAudioRequest=null;if(grantResults.length>0&&grantResults[0]==PackageManager.PERMISSION_GRANTED)request.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});else request.deny();}
 @Override public void onBackPressed(){if(webView!=null&&webView.canGoBack())webView.goBack();else super.onBackPressed();}
}