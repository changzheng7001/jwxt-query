.class public Lcom/cicp/empty/WebActivity$Bridge;
.super Ljava/lang/Object;
.source "WebActivity.java"

.annotation system Ldalvik/annotation/EnclosingClass;
    value = Lcom/cicp/empty/WebActivity;
.end annotation

.annotation system Ldalvik/annotation/InnerClass;
    accessFlags = 0x1
    name = "Bridge"
.end annotation

.field final synthetic this$0:Lcom/cicp/empty/WebActivity;

.method public constructor <init>(Lcom/cicp/empty/WebActivity;)V
    .registers 2

    iput-object p1, p0, Lcom/cicp/empty/WebActivity$Bridge;->this$0:Lcom/cicp/empty/WebActivity;

    invoke-direct {p0}, Ljava/lang/Object;-><init>()V

    return-void
.end method

.method public backToApp()V
    .registers 2

    .annotation runtime Landroid/webkit/JavascriptInterface;
    .end annotation

    iget-object v0, p0, Lcom/cicp/empty/WebActivity$Bridge;->this$0:Lcom/cicp/empty/WebActivity;

    invoke-virtual {v0}, Lcom/cicp/empty/WebActivity;->finish()V

    return-void
.end method

.method public showNativeLogin()V
    .registers 2

    .annotation runtime Landroid/webkit/JavascriptInterface;
    .end annotation

    iget-object v0, p0, Lcom/cicp/empty/WebActivity$Bridge;->this$0:Lcom/cicp/empty/WebActivity;

    invoke-static {v0}, Lcom/cicp/empty/NativeLogin;->show(Landroid/app/Activity;)V

    return-void
.end method
