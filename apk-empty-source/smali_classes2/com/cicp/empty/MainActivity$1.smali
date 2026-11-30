.class Lcom/cicp/empty/MainActivity$1;
.super Ljava/lang/Object;
.source "MainActivity.java"

# interfaces
.implements Ljava/lang/Runnable;


# instance fields
.field final synthetic this$0:Lcom/cicp/empty/MainActivity;


# direct methods
.method public constructor <init>(Lcom/cicp/empty/MainActivity;)V
    .registers 2

    invoke-direct {p0}, Ljava/lang/Object;-><init>()V

    iput-object p1, p0, Lcom/cicp/empty/MainActivity$1;->this$0:Lcom/cicp/empty/MainActivity;

    return-void
.end method


# virtual methods
.method public run()V
    .registers 2

    iget-object v0, p0, Lcom/cicp/empty/MainActivity$1;->this$0:Lcom/cicp/empty/MainActivity;

    invoke-virtual {v0}, Lcom/cicp/empty/MainActivity;->gotoSchedule()V

    return-void
.end method
