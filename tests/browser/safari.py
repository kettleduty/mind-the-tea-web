# Opens pages in WebKit, the engine inside Safari, for engines.mjs. It takes one
# order on each line, in JSON, and answers each one the same way.

import json
import sys

import gi

gi.require_version('Gtk', '3.0')
gi.require_version('WebKit2', '4.1')
from gi.repository import GLib, Gtk, WebKit2  # noqa: E402

# An iPhone puts every letter exactly where it belongs, not on the nearest pixel.
look = Gtk.Settings.get_default()
look.set_property('gtk-xft-hinting', 0)
look.set_property('gtk-xft-hintstyle', 'hintnone')
look.set_property('gtk-xft-rgba', 'none')

phones = {}


def answer(n, **what):
    print(json.dumps({'n': n, **what}), flush=True)


def open_page(n, name, url, width, height, script, style):
    every = WebKit2.UserContentInjectedFrames.TOP_FRAME
    first = WebKit2.UserContentManager()
    first.add_script(WebKit2.UserScript.new(
        script, every, WebKit2.UserScriptInjectionTime.START, None, None))
    first.add_style_sheet(WebKit2.UserStyleSheet.new(
        style, every, WebKit2.UserStyleLevel.USER, None, None))
    view = WebKit2.WebView(
        user_content_manager=first, web_context=WebKit2.WebContext.new_ephemeral())
    view.get_settings().set_enable_webgl(True)
    window = Gtk.Window(type=Gtk.WindowType.POPUP)
    window.set_default_size(width, height)
    window.add(view)
    window.show_all()
    phones[name] = window, view
    once_loaded(n, view)
    view.load_uri(url)


def reload(n, name):
    view = phones[name][1]
    once_loaded(n, view)
    view.reload()


def once_loaded(n, view):
    def changed(_, event):
        if event == WebKit2.LoadEvent.FINISHED:
            view.disconnect(watching)
            answer(n, value=True)

    watching = view.connect('load-changed', changed)


def script(n, name, code, given):
    def finished(view, result):
        try:
            value = view.call_async_javascript_function_finish(result).to_string()
            answer(n, value=json.loads(value))
        except GLib.Error as error:
            answer(n, error=error.message)

    body = f'const got = await ({code})({json.dumps(given)}); return JSON.stringify(got ?? null);'
    phones[name][1].call_async_javascript_function(body, -1, None, None, None, None, finished)


def picture(n, name, file, whole):
    def finished(view, result):
        try:
            view.get_snapshot_finish(result).write_to_png(file)
            answer(n, value=True)
        except GLib.Error as error:
            answer(n, error=error.message)

    region = WebKit2.SnapshotRegion.FULL_DOCUMENT if whole else WebKit2.SnapshotRegion.VISIBLE
    phones[name][1].get_snapshot(region, WebKit2.SnapshotOptions.NONE, None, finished)


def close(n, name):
    phones.pop(name)[0].destroy()
    answer(n, value=True)


ORDERS = {'open': open_page, 'reload': reload, 'script': script, 'picture': picture, 'close': close}


def order(source, condition):
    line = sys.stdin.readline()
    if not line:
        Gtk.main_quit()
        return False
    what = json.loads(line)
    ORDERS[what.pop('do')](**what)
    return True


GLib.io_add_watch(sys.stdin, GLib.IO_IN | GLib.IO_HUP, order)
Gtk.main()
