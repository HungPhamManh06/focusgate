using System.Drawing.Drawing2D;
using FocusGate.Agent.Poc.Services;
using Windows.Media.Control;
using Manager = Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager;
using Session = Windows.Media.Control.GlobalSystemMediaTransportControlsSession;

namespace FocusGate.Agent.Poc.UI;

internal sealed class MediaIsland : Form
{
    private readonly Label _song = new() { ForeColor = Color.White, AutoEllipsis = true, TextAlign = ContentAlignment.MiddleLeft };
    private readonly Label _task = new() { ForeColor = Color.Aquamarine, AutoEllipsis = true, TextAlign = ContentAlignment.MiddleLeft };
    private readonly System.Windows.Forms.Timer _clock = new() { Interval = 1000 };
    private Manager? _manager;
    private Session? _session;
    private ActiveFocusSummary? _focus;
    private bool _private;
    private int _version;
    protected override bool ShowWithoutActivation => true;

    internal MediaIsland()
    {
        FormBorderStyle = FormBorderStyle.None;
        StartPosition = FormStartPosition.Manual;
        BackColor = Color.FromArgb(22,22,27);
        TopMost = true;
        ShowInTaskbar = false;
        Font = new Font("Segoe UI", 10f);
        ClientSize = new Size(416, 78);
        var screen = Screen.PrimaryScreen?.WorkingArea ?? SystemInformation.WorkingArea;
        Location = new Point(screen.Left + (screen.Width - Width)/2, screen.Top + 12);
        using var path = new GraphicsPath();
        path.AddRoundedRectangle(ClientRectangle, new Size(28,28));
        Region = new Region(path);
        _song.SetBounds(18, 7, 246, 30);
        _task.SetBounds(18, 39, 330, 30);
        Controls.AddRange([_song,_task]);
        void Add(string text, int x, int y, Action action)
        {
            var button = new Button {Text=text, FlatStyle=FlatStyle.Flat, ForeColor=Color.White, BackColor=Color.FromArgb(45,45,52)};
            button.FlatAppearance.BorderSize=0;
            button.SetBounds(x,y,44,30);
            button.Click+=(_,_)=>action();
            Controls.Add(button);
        }
        Add("⏮",266,7,()=>Command(-1));
        Add("▶Ⅱ",312,7,()=>Command(0));
        Add("⏭",358,7,()=>Command(1));
        Add("◉",358,39,()=>{_private=!_private; UpdateClock(); ReadMetadata();});
        _clock.Tick+=(_,_)=>UpdateClock();
        Shown+=async (_,_)=>{
            try {
                var manager=await Manager.RequestAsync();
                if(IsDisposed)return;
                _manager=manager;
                manager.CurrentSessionChanged+=OnChanged;
                Connect();
            } catch { if(!IsDisposed)_song.Text="Media unavailable"; }
        };
    }

    internal void SetFocus(ActiveFocusSummary? focus)
    {
        _focus=focus;
        _clock.Enabled=focus?.Status=="running";
        UpdateClock();
    }
    private void UpdateClock()
    {
        if(_focus is not { } f){_task.Text="FocusGate";return;}
        var end=f.PausedAt??DateTimeOffset.UtcNow;
        var elapsed=Math.Max(0,(int)(end-(f.StartedAt??end)).TotalSeconds-f.PausedSeconds);
        var seconds=f.Mode=="open_ended"?elapsed:Math.Max(0,f.PlannedMinutes*60-elapsed);
        var label=_private?"FocusGate":f.TaskTitle??"Focus";
        _task.Text=$"{(f.Status=="paused"?"Ⅱ":"●")}  {seconds/60:00}:{seconds%60:00}    {label}";
    }
    private void Post(Action action)
    {
        if(!IsDisposed && IsHandleCreated)try { BeginInvoke(action); } catch(InvalidOperationException) {}
    }
    private void OnChanged(Manager sender, CurrentSessionChangedEventArgs args)=>Post(Connect);
    private void OnMedia(Session sender, MediaPropertiesChangedEventArgs args)=>Post(ReadMetadata);
    private void OnPlay(Session sender, PlaybackInfoChangedEventArgs args)=>Post(ReadMetadata);
    private void Detach()
    {
        if(_session is null)return;
        _session.MediaPropertiesChanged-=OnMedia;
        _session.PlaybackInfoChanged-=OnPlay;
        _session=null;
    }
    private void Connect()
    {
        try {
            Detach();
            _session=_manager?.GetCurrentSession();
            if(_session!=null){
                _session.MediaPropertiesChanged+=OnMedia;
                _session.PlaybackInfoChanged+=OnPlay;
            }
            ReadMetadata();
        } catch { _song.Text="Media unavailable"; }
    }
    private async void ReadMetadata()
    {
        var version=++_version;
        if(_private || _session is not { } player){_song.Text=_private?"♫  •••":"♫  No media";return;}
        try {
            var meta=await player.TryGetMediaPropertiesAsync();
            if(IsDisposed || version!=_version)return;
            var playing=player.GetPlaybackInfo().PlaybackStatus==GlobalSystemMediaTransportControlsSessionPlaybackStatus.Playing;
            _song.Text=(playing?"♫  ":"Ⅱ  ")+meta.Title+(string.IsNullOrEmpty(meta.Artist)?"":" · "+meta.Artist);
        } catch { if(!IsDisposed && version==_version)_song.Text="Media unavailable"; }
    }
    private async void Command(int direction)
    {
        if(_session is not { } player)return;
        try {
            if(direction<0)await player.TrySkipPreviousAsync();
            else if(direction>0)await player.TrySkipNextAsync();
            else await player.TryTogglePlayPauseAsync();
        } catch { if(!IsDisposed) Connect(); }
    }
    protected override void Dispose(bool disposing)
    {
        if(disposing){
            ++_version;
            _clock.Dispose();
            if(_manager!=null)_manager.CurrentSessionChanged-=OnChanged;
            Detach();
        }
        base.Dispose(disposing);
    }
}
