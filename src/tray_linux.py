"""Private StatusNotifier bridge for a single Herdr Wayland window on Hyprland."""
import json
import os
import re
import shutil
import signal
import subprocess
import sys

WATCHER='org.kde.StatusNotifierWatcher'
ITEM='org.kde.StatusNotifierItem'
MENU='com.canonical.dbusmenu'
PROP='org.freedesktop.DBus.Properties'
ADDRESS=re.compile(r'0x[0-9a-fA-F]+\Z')

class Tray:
    def __init__(self, io, pid):
        self.io, self.pid, self.parked = io, pid, None
        self.space=f'special:herdr-tray-{pid}'

    def hide(self):
        if self.parked:
            return True
        current=self.io.find(self.pid) if self.io.host else None
        if not current:
            return False
        address,workspace=current
        if type(workspace) is not int or workspace<=0:
            return False
        self.parked=(address,workspace)
        # Journal to Rust before moving, so a bridge crash cannot strand the window.
        self.io.emit('park',address,workspace)
        try:
            moved=self.io.move(self.space,address)
        except (OSError,subprocess.SubprocessError):
            # Unknown outcome: preserve the recovery journal for this address.
            return False
        if not moved:
            if self.io.find(self.pid)==(address,workspace):
                self.parked=None
                self.io.emit('unpark')
            return False
        return True

    def show(self,focus=True):
        current=self.io.find(self.pid)
        if not current:
            return False
        address,_=current
        if self.parked:
            expected,workspace=self.parked
            if address!=expected or not self.io.move(workspace,address):
                return False
            self.parked=None
            self.io.emit('unpark')
        if focus:
            self.io.activate(address)
        return True

    def check(self):
        if not self.io.host and self.parked:
            self.show(focus=False)

    def menu(self,node,event):
        if node==1 and event=='clicked':
            self.io.emit('quit')

class Hypr:
    def __init__(self):
        self.binary=shutil.which('hyprctl')
    def call(self,*args):
        if not self.binary:
            return ''
        result=subprocess.run([self.binary,*args],capture_output=True,text=True,timeout=1.0,check=False)
        return result.stdout.strip() if result.returncode==0 else ''
    def find(self,pid):
        try:
            rows=json.loads(self.call('-j','clients'))
            window=[r for r in rows if r.get('pid')==pid and r.get('mapped') is True and
                    isinstance(r.get('address'),str) and ADDRESS.fullmatch(r['address'])]
            if len(window)!=1:
                return None
            w=window[0]; ws=w.get('workspace') or {}
            return w['address'],ws.get('name') if str(ws.get('name','')).startswith('special:') else ws.get('id')
        except (TypeError,ValueError,AttributeError,subprocess.SubprocessError):
            return None
    def move(self,workspace,address):
        if not isinstance(address,str) or not ADDRESS.fullmatch(address):
            return False
        if not ((type(workspace) is int and workspace>0) or
                (isinstance(workspace,str) and re.fullmatch(r'special:herdr-tray-[1-9][0-9]*',workspace))):
            return False
        if self.call('dispatch','movetoworkspacesilent',f'{workspace},address:{address}')=='ok':
            return True
        # Hyprland 0.57 changed dispatch to a single Lua dispatcher expression.
        return self.call('dispatch',f'hl.dsp.window.move({{window="address:{address}",workspace="{workspace}",follow=false}})')=='ok'
    def activate(self,address):
        if isinstance(address,str) and ADDRESS.fullmatch(address):
            if self.call('dispatch','focuswindow',f'address:{address}')!='ok':
                self.call('dispatch',f'hl.dsp.focus({{window="address:{address}"}})')
    def emit(self,*args):
        print(*args,flush=True)

def recover(pid,address,workspace):
    h=Hypr()
    current=h.find(pid)
    if current and current==(address,f'special:herdr-tray-{pid}') and workspace>0:
        h.move(workspace,address)

def main(pid):
    if not os.getenv('WAYLAND_DISPLAY') or not os.getenv('HYPRLAND_INSTANCE_SIGNATURE'):
        return
    import dbus
    import dbus.service
    from dbus.mainloop.glib import DBusGMainLoop
    import gi
    gi.require_version("GdkPixbuf","2.0")
    from gi.repository import GLib,GdkPixbuf
    DBusGMainLoop(set_as_default=True)
    icon=bytes.fromhex(sys.stdin.buffer.readline(256*1024).decode('ascii'))
    pixbuf=GdkPixbuf.PixbufLoader.new_with_type('png')
    pixbuf.write(icon); pixbuf.close()
    pix=pixbuf.get_pixbuf().scale_simple(32,32,GdkPixbuf.InterpType.BILINEAR)
    p=pix.get_pixels(); stride=pix.get_rowstride(); ch=pix.get_n_channels()
    argb=bytes(v for y in range(32) for x in range(32)
               for v in ([p[y*stride+x*ch+3] if ch==4 else 255]+list(p[y*stride+x*ch:y*stride+x*ch+3])))
    bus=dbus.SessionBus()
    bus_name=f'org.kde.StatusNotifierItem-{os.getpid()}-1'
    name=dbus.service.BusName(bus_name,bus)
    io=Hypr(); io.host=False
    tray=Tray(io,pid)
    loop=GLib.MainLoop()
    registered=None
    last_ready=None
    dmenu_props=dbus.Dictionary({'label':'Sair','enabled':dbus.Boolean(True),'visible':dbus.Boolean(True)},signature='sv')

    class Properties(dbus.service.Object):
        def properties(self,iface): return {}
        @dbus.service.method(PROP,in_signature='s',out_signature='a{sv}')
        def GetAll(self,iface):
            return dbus.Dictionary(self.properties(iface),signature='sv')
        @dbus.service.method(PROP,in_signature='ss',out_signature='v')
        def Get(self,iface,prop):
            try: return self.properties(iface)[prop]
            except KeyError as err: raise dbus.exceptions.DBusException('unknown property',name='org.freedesktop.DBus.Error.UnknownProperty') from err

    class Item(Properties):
        def properties(self,iface):
            return {} if iface!=ITEM else {
                'Category':'ApplicationStatus','Id':'herdr','Title':'Herdr','Status':'Active',
                'WindowId':dbus.UInt32(0),'IconName':'',
                'IconPixmap':dbus.Array([(32,32,dbus.ByteArray(argb))],signature='(iiay)'),
                'OverlayIconName':'','AttentionIconName':'','IconThemePath':'',
                'Menu':dbus.ObjectPath('/MenuBar'),'ItemIsMenu':dbus.Boolean(False)}
        @dbus.service.method(ITEM,in_signature='ii',out_signature='')
        def Activate(self,x,y):
            tray.show()
        @dbus.service.method(ITEM,in_signature='ii',out_signature='')
        def ContextMenu(self,x,y):
            pass  # The tray host shows the advertised DBusMenu.
        @dbus.service.method(ITEM,in_signature='ii',out_signature='')
        def SecondaryActivate(self,x,y):
            pass
        @dbus.service.method(ITEM,in_signature='is',out_signature='')
        def Scroll(self,delta,orientation):
            pass

    class Menu(Properties):
        def properties(self,iface):
            return {} if iface!=MENU else {'Version':dbus.UInt32(3),'TextDirection':'ltr','Status':'normal'}
        @dbus.service.method(MENU,in_signature='iias',out_signature='u(ia{sv}av)')
        def GetLayout(self,parent,depth,props):
            child=dbus.Struct((1,dmenu_props,dbus.Array([],signature='v')),signature='ia{sv}av',variant_level=1)
            empty=dbus.Array([],signature='v')
            layout=(1,dmenu_props,empty) if parent==1 else (0,dbus.Dictionary({'children-display':'submenu'},signature='sv'),
                             dbus.Array([child],signature='v') if depth!=0 else empty)
            return dbus.UInt32(1),layout
        @dbus.service.method(MENU,in_signature='aias',out_signature='a(ia{sv})')
        def GetGroupProperties(self,ids,props):
            return [(1,dmenu_props)] if not ids or 1 in ids else []
        @dbus.service.method(MENU,in_signature='is',out_signature='v')
        def GetProperty(self,node,prop):
            return dmenu_props.get(prop,'')
        @dbus.service.method(MENU,in_signature='i',out_signature='b')
        def AboutToShow(self,node):
            return False
        @dbus.service.method(MENU,in_signature='isvu',out_signature='')
        def Event(self,node,event,data,stamp):
            tray.menu(node,event)
        @dbus.service.method(MENU,in_signature='a(isvu)',out_signature='ai')
        def EventGroup(self,events):
            for node,event,data,stamp in events: tray.menu(node,event)
            return []

    item=Item(name,'/StatusNotifierItem'); menu=Menu(name,'/MenuBar')

    def monitor():
        nonlocal registered,last_ready
        try:
            owner=bus.get_name_owner(WATCHER)
            peer=bus.get_object(WATCHER,'/StatusNotifierWatcher',introspect=False)
            host=bool(peer.Get(WATCHER,'IsStatusNotifierHostRegistered',dbus_interface=PROP,timeout=0.7))
            if host and owner!=registered:
                peer.RegisterStatusNotifierItem(bus_name,dbus_interface=WATCHER,timeout=0.7)
                registered=owner
            io.host=host and registered==owner
        except dbus.DBusException:
            io.host=False
            registered=None
        ready=bool(io.host and io.binary)
        if ready!=last_ready:
            io.emit('ready' if ready else 'unavailable')
            last_ready=ready
        tray.check()
        return True

    # The first binary asset line was read above; Rust sends one short line per command.
    def command(fd,condition):
        raw=sys.stdin.buffer.readline(64)
        if not raw:
            tray.show(focus=False) if tray.parked else None
            loop.quit()
            return False
        if raw==b'hide\n':
            monitor()
            tray.hide()
        return True

    signal.signal(signal.SIGTERM,lambda *_:loop.quit())
    GLib.io_add_watch(sys.stdin.fileno(),GLib.PRIORITY_DEFAULT,GLib.IO_IN|GLib.IO_HUP,command)
    GLib.timeout_add(1000,monitor)
    monitor()
    try:
        loop.run()
    finally:
        if tray.parked: tray.show(focus=False)

if __name__=='__main__':
    if len(sys.argv)==5 and sys.argv[1]=='recover' and ADDRESS.fullmatch(sys.argv[3]):
        recover(int(sys.argv[2]),sys.argv[3],int(sys.argv[4]))
    elif len(sys.argv)==2:
        main(int(sys.argv[1]))
