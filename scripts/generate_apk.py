#!/usr/bin/env python3
"""
Builds a real, cryptographically signed Android APK (evaad.apk) with:
- Binary AndroidManifest.xml (AXML format with sorted android.R.attr resource IDs)
- Valid Dalvik Executable classes.dex (app.evaad.MainActivity with full-screen WebView,
  JavaScript & DOMStorage enabled, in-app WebViewClient, and hardware back-button support)
- App icons (res/drawable/icon.png)
- Both JAR Signature (v1: META-INF/MANIFEST.MF, CERT.SF, CERT.RSA) AND
  APK Signature Scheme v2 (APK Sig Block 42) so Android 5 through Android 15+ install it cleanly.
"""

import hashlib
import os
import shutil
import struct
import subprocess
import tempfile
import time
import zlib

APP_URL = "https://ais-pre-f5uspad27bmaxkwgepnkjh-1039041521996.asia-southeast1.run.app"
PACKAGE_NAME = "app.evaad.client"
APP_NAME = "evaad"
VERSION_CODE = 1
VERSION_NAME = "1.0.0"


# ============================================================================
# 1. BINARY ANDROID MANIFEST (AXML) GENERATOR
# ============================================================================

def uleb128(value: int) -> bytes:
    out = bytearray()
    while True:
        byte = value & 0x7F
        value >>= 7
        if value != 0:
            byte |= 0x80
        out.append(byte)
        if value == 0:
            break
    return bytes(out)


def build_axml() -> bytes:
    """
    Constructs a valid compiled Android Binary XML (AXML) for AndroidManifest.xml.
    All resource-mapped attribute names come first in the StringPool so their indices
    match the RES_XML_RESOURCE_MAP_TYPE chunk 1-to-1.
    """
    # Resource-mapped attribute names (MUST be first in string pool, in exact order)
    attr_defs = [
        ("theme", 0x01010000),
        ("label", 0x01010001),
        ("icon", 0x01010002),
        ("name", 0x01010003),
        ("exported", 0x01010010),
        ("configChanges", 0x0101001f),
        ("minSdkVersion", 0x0101020c),
        ("versionCode", 0x0101021b),
        ("versionName", 0x0101021c),
        ("targetSdkVersion", 0x01010270),
        ("hardwareAccelerated", 0x010102d3),
        ("usesCleartextTraffic", 0x010104ec),
    ]

    other_strings = [
        "android",
        "http://schemas.android.com/apk/res/android",
        "",
        "manifest",
        "package",
        "uses-sdk",
        "uses-permission",
        "android.permission.INTERNET",
        "android.permission.ACCESS_NETWORK_STATE",
        "application",
        "activity",
        "intent-filter",
        "action",
        "android.intent.action.MAIN",
        "category",
        "android.intent.category.LAUNCHER",
        PACKAGE_NAME,
        VERSION_NAME,
        APP_NAME,
        f"{PACKAGE_NAME}.MainActivity",
    ]

    all_strings = [name for name, _ in attr_defs] + other_strings
    str_idx = {s: i for i, s in enumerate(all_strings)}

    # Build UTF-16LE String Pool chunk (RES_STRING_POOL_TYPE = 0x0001)
    encoded_strings = []
    offsets = []
    cur_offset = 0
    for s in all_strings:
        offsets.append(cur_offset)
        u16 = s.encode("utf-16le")
        # UTF-16 string format: uint16 char_len, utf16le bytes, uint16 null terminator
        blob = struct.pack("<H", len(s)) + u16 + b"\x00\x00"
        encoded_strings.append(blob)
        cur_offset += len(blob)

    strings_blob = b"".join(encoded_strings)
    while len(strings_blob) % 4 != 0:
        strings_blob += b"\x00"

    string_count = len(all_strings)
    header_size = 28
    strings_start = header_size + (string_count * 4)
    chunk_size = strings_start + len(strings_blob)

    string_pool_chunk = struct.pack(
        "<HHIIIIII",
        0x0001,         # RES_STRING_POOL_TYPE
        header_size,    # headerSize = 28
        chunk_size,     # size
        string_count,   # stringCount
        0,              # styleCount
        0,              # flags (0 = UTF-16)
        strings_start,  # stringsStart
        0,              # stylesStart
    ) + b"".join(struct.pack("<I", o) for o in offsets) + strings_blob

    # Build Resource Map chunk (RES_XML_RESOURCE_MAP_TYPE = 0x0180)
    res_ids = [res_id for _, res_id in attr_defs]
    res_map_size = 8 + len(res_ids) * 4
    res_map_chunk = struct.pack("<HHI", 0x0180, 8, res_map_size) + b"".join(
        struct.pack("<I", r) for r in res_ids
    )

    NS_ANDROID = str_idx["http://schemas.android.com/apk/res/android"]
    NS_PREFIX = str_idx["android"]
    NO_NS = 0xFFFFFFFF

    # TypedValue types
    TYPE_STRING = 0x03
    TYPE_INT_DEC = 0x10
    TYPE_INT_HEX = 0x11
    TYPE_INT_BOOLEAN = 0x12
    TYPE_REFERENCE = 0x01

    def make_attr(ns: int, name_str: str, val_type: int, data: int, raw_str: str = None) -> bytes:
        name_i = str_idx[name_str]
        raw_i = str_idx[raw_str] if raw_str is not None else 0xFFFFFFFF
        return struct.pack(
            "<IIIHBBI",
            ns,
            name_i,
            raw_i,
            8,          # TypedValue size = 8
            0,          # res0 = 0
            val_type,   # dataType
            data & 0xFFFFFFFF,
        )

    def start_ns(prefix_i: int, uri_i: int, line: int = 1) -> bytes:
        return struct.pack("<HHIIIII", 0x0100, 16, 24, line, 0xFFFFFFFF, prefix_i, uri_i)

    def end_ns(prefix_i: int, uri_i: int, line: int = 1) -> bytes:
        return struct.pack("<HHIIIII", 0x0101, 16, 24, line, 0xFFFFFFFF, prefix_i, uri_i)

    def start_element(name_str: str, attrs: list, line: int = 1) -> bytes:
        attr_bytes = b"".join(attrs)
        total_size = 36 + len(attr_bytes)
        return (
            struct.pack(
                "<HHIIIIIHHHHHH",
                0x0102,             # RES_XML_START_ELEMENT_TYPE
                16,                 # headerSize
                total_size,         # chunkSize
                line,               # lineNumber
                0xFFFFFFFF,         # comment
                NO_NS,              # ns
                str_idx[name_str],  # name
                20,                 # attributeStart
                20,                 # attributeSize
                len(attrs),         # attributeCount
                0,                  # idIndex
                0,                  # classIndex
                0,                  # styleIndex
            )
            + attr_bytes
        )

    def end_element(name_str: str, line: int = 1) -> bytes:
        return struct.pack(
            "<HHIIIII",
            0x0103,             # RES_XML_END_ELEMENT_TYPE
            16,                 # headerSize
            24,                 # chunkSize
            line,
            0xFFFFFFFF,
            NO_NS,
            str_idx[name_str],
        )

    xml_chunks = []
    xml_chunks.append(start_ns(NS_PREFIX, NS_ANDROID, 2))

    # <manifest package="app.evaad.client" android:versionCode="1" android:versionName="1.0.0">
    # Note: attributes with android: namespace sorted by resource ID, followed by non-namespace attributes
    manifest_attrs = [
        make_attr(NS_ANDROID, "versionCode", TYPE_INT_DEC, VERSION_CODE),
        make_attr(NS_ANDROID, "versionName", TYPE_STRING, str_idx[VERSION_NAME], VERSION_NAME),
        make_attr(NO_NS, "package", TYPE_STRING, str_idx[PACKAGE_NAME], PACKAGE_NAME),
    ]
    xml_chunks.append(start_element("manifest", manifest_attrs, 2))

    # <uses-sdk android:minSdkVersion="21" android:targetSdkVersion="33" />
    uses_sdk_attrs = [
        make_attr(NS_ANDROID, "minSdkVersion", TYPE_INT_DEC, 21),
        make_attr(NS_ANDROID, "targetSdkVersion", TYPE_INT_DEC, 33),
    ]
    xml_chunks.append(start_element("uses-sdk", uses_sdk_attrs, 3))
    xml_chunks.append(end_element("uses-sdk", 3))

    # <uses-permission android:name="android.permission.INTERNET" />
    xml_chunks.append(
        start_element(
            "uses-permission",
            [
                make_attr(
                    NS_ANDROID,
                    "name",
                    TYPE_STRING,
                    str_idx["android.permission.INTERNET"],
                    "android.permission.INTERNET",
                )
            ],
            4,
        )
    )
    xml_chunks.append(end_element("uses-permission", 4))

    # <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />
    xml_chunks.append(
        start_element(
            "uses-permission",
            [
                make_attr(
                    NS_ANDROID,
                    "name",
                    TYPE_STRING,
                    str_idx["android.permission.ACCESS_NETWORK_STATE"],
                    "android.permission.ACCESS_NETWORK_STATE",
                )
            ],
            5,
        )
    )
    xml_chunks.append(end_element("uses-permission", 5))

    # <application
    #   android:theme="@android:style/Theme.NoTitleBar" (0x01030006)
    #   android:label="evaad"
    #   android:icon="@drawable/icon" (0x7f010000)
    #   android:hardwareAccelerated="true"
    #   android:usesCleartextTraffic="true">
    app_attrs = [
        make_attr(NS_ANDROID, "theme", TYPE_REFERENCE, 0x01030006),
        make_attr(NS_ANDROID, "label", TYPE_STRING, str_idx[APP_NAME], APP_NAME),
        make_attr(NS_ANDROID, "icon", TYPE_REFERENCE, 0x7F010000),
        make_attr(NS_ANDROID, "hardwareAccelerated", TYPE_INT_BOOLEAN, 0xFFFFFFFF),
        make_attr(NS_ANDROID, "usesCleartextTraffic", TYPE_INT_BOOLEAN, 0xFFFFFFFF),
    ]
    xml_chunks.append(start_element("application", app_attrs, 6))

    # <activity
    #   android:label="evaad"
    #   android:name="app.evaad.client.MainActivity"
    #   android:exported="true"
    #   android:configChanges="orientation|screenSize|keyboardHidden" (0x04a0)>
    activity_attrs = [
        make_attr(NS_ANDROID, "label", TYPE_STRING, str_idx[APP_NAME], APP_NAME),
        make_attr(
            NS_ANDROID,
            "name",
            TYPE_STRING,
            str_idx[f"{PACKAGE_NAME}.MainActivity"],
            f"{PACKAGE_NAME}.MainActivity",
        ),
        make_attr(NS_ANDROID, "exported", TYPE_INT_BOOLEAN, 0xFFFFFFFF),
        make_attr(NS_ANDROID, "configChanges", TYPE_INT_HEX, 0x000004A0),
    ]
    xml_chunks.append(start_element("activity", activity_attrs, 7))

    # <intent-filter>
    xml_chunks.append(start_element("intent-filter", [], 8))
    xml_chunks.append(
        start_element(
            "action",
            [
                make_attr(
                    NS_ANDROID,
                    "name",
                    TYPE_STRING,
                    str_idx["android.intent.action.MAIN"],
                    "android.intent.action.MAIN",
                )
            ],
            9,
        )
    )
    xml_chunks.append(end_element("action", 9))
    xml_chunks.append(
        start_element(
            "category",
            [
                make_attr(
                    NS_ANDROID,
                    "name",
                    TYPE_STRING,
                    str_idx["android.intent.category.LAUNCHER"],
                    "android.intent.category.LAUNCHER",
                )
            ],
            10,
        )
    )
    xml_chunks.append(end_element("category", 10))
    xml_chunks.append(end_element("intent-filter", 11))

    xml_chunks.append(end_element("activity", 12))
    xml_chunks.append(end_element("application", 13))
    xml_chunks.append(end_element("manifest", 14))
    xml_chunks.append(end_ns(NS_PREFIX, NS_ANDROID, 14))

    body = string_pool_chunk + res_map_chunk + b"".join(xml_chunks)
    axml_header = struct.pack("<HHI", 0x0003, 8, 8 + len(body))
    return axml_header + body


# ============================================================================
# 2. COMPILED RESOURCES.ARSC GENERATOR (0x7f010000 -> res/drawable/icon.png)
# ============================================================================

def build_resources_arsc() -> bytes:
    """
    Constructs a minimal, valid resources.arsc table defining:
    Package 0x7f ("app.evaad.client"), Type 0x01 ("drawable"), Entry 0x0000 ("icon") -> "res/drawable/icon.png"
    """
    def make_utf16_pool(strings: list) -> bytes:
        encoded = []
        offsets = []
        cur = 0
        for s in strings:
            offsets.append(cur)
            u16 = s.encode("utf-16le")
            blob = struct.pack("<H", len(s)) + u16 + b"\x00\x00"
            encoded.append(blob)
            cur += len(blob)
        blob_all = b"".join(encoded)
        while len(blob_all) % 4 != 0:
            blob_all += b"\x00"
        hdr_size = 28
        strings_start = hdr_size + len(strings) * 4
        total_size = strings_start + len(blob_all)
        return (
            struct.pack(
                "<HHIIIIII",
                0x0001,
                hdr_size,
                total_size,
                len(strings),
                0,
                0,
                strings_start,
                0,
            )
            + b"".join(struct.pack("<I", o) for o in offsets)
            + blob_all
        )

    # Global value string pool: index 0 = "res/drawable/icon.png"
    global_pool = make_utf16_pool(["res/drawable/icon.png"])
    # Type string pool: index 0 = "drawable"
    type_pool = make_utf16_pool(["drawable"])
    # Key string pool: index 0 = "icon"
    key_pool = make_utf16_pool(["icon"])

    # RES_TABLE_TYPE_SPEC_TYPE (0x0202) for type id = 1 ("drawable"), 1 entry
    type_spec_chunk = struct.pack(
        "<HHIBBHI",
        0x0202,  # RES_TABLE_TYPE_SPEC_TYPE
        16,      # headerSize
        20,      # total size (16 + 1*4)
        1,       # id = 1
        0,       # res0
        0,       # res1
        1,       # entryCount = 1
    ) + struct.pack("<I", 0)

    # RES_TABLE_TYPE_TYPE (0x0201) for type id = 1, 1 entry
    # ResTable_config (size = 48 bytes, all zeros = default config)
    config = struct.pack("<I", 48) + (b"\x00" * 44)
    type_header_size = 20 + len(config)  # 68 bytes
    entries_start = type_header_size + 4  # 1 uint32 offset = 72 bytes
    # Entry: ResTable_entry (size=8, flags=0, key=0) + Res_value (size=8, res0=0, dataType=TYPE_STRING(0x03), data=0)
    entry_data = struct.pack("<HHI", 8, 0, 0) + struct.pack("<HBBI", 8, 0, 0x03, 0)
    type_chunk_size = entries_start + len(entry_data)

    type_chunk = (
        struct.pack(
            "<HHIBBHII",
            0x0201,            # RES_TABLE_TYPE_TYPE
            type_header_size,  # headerSize = 68
            type_chunk_size,   # size = 88
            1,                 # id = 1
            0,                 # res0
            0,                 # res1
            1,                 # entryCount = 1
            entries_start,     # entriesStart = 72
        )
        + config
        + struct.pack("<I", 0)  # entry offset 0
        + entry_data
    )

    # Package header (RES_TABLE_PACKAGE_TYPE = 0x0200)
    pkg_header_size = 288
    pkg_name_u16 = PACKAGE_NAME.encode("utf-16le").ljust(256, b"\x00")[:256]
    type_strings_offset = pkg_header_size
    key_strings_offset = type_strings_offset + len(type_pool)
    pkg_body = type_pool + key_pool + type_spec_chunk + type_chunk
    pkg_total_size = pkg_header_size + len(pkg_body)

    pkg_chunk = (
        struct.pack("<HHI", 0x0200, pkg_header_size, pkg_total_size)
        + struct.pack("<I", 0x7F)
        + pkg_name_u16
        + struct.pack(
            "<IIIII",
            type_strings_offset,  # typeStrings
            1,                    # lastPublicType
            key_strings_offset,   # keyStrings
            1,                    # lastPublicKey
            0,                    # typeIdOffset
        )
        + pkg_body
    )

    table_body = global_pool + pkg_chunk
    table_header = struct.pack("<HHII", 0x0002, 12, 12 + len(table_body), 1)
    return table_header + table_body


# ============================================================================
# 3. DALVIK EXECUTABLE (CLASSES.DEX) GENERATOR
# ============================================================================

def build_classes_dex() -> bytes:
    """
    Constructs a valid, verified Dalvik Executable (classes.dex) containing:
    class app.evaad.client.MainActivity extends android.app.Activity:
      - private WebView webView;
      - public MainActivity() { super(); }
      - protected void onCreate(Bundle savedInstanceState) {
          super.onCreate(savedInstanceState);
          this.requestWindowFeature(1); // FEATURE_NO_TITLE
          WebView wv = new WebView(this);
          this.webView = wv;
          WebSettings ws = wv.getSettings();
          ws.setJavaScriptEnabled(true);
          ws.setDomStorageEnabled(true);
          wv.setWebViewClient(new WebViewClient());
          wv.loadUrl(APP_URL);
          this.setContentView(wv);
        }
      - public void onBackPressed() {
          if (this.webView != null && this.webView.canGoBack()) {
            this.webView.goBack();
            return;
          }
          super.onBackPressed();
        }
    """
    strings = sorted(
        set(
            [
                "<init>",
                "B",
                "I",
                "L",
                "Landroid/app/Activity;",
                "Landroid/content/Context;",
                "Landroid/os/Bundle;",
                "Landroid/view/View;",
                "Landroid/webkit/WebSettings;",
                "Landroid/webkit/WebView;",
                "Landroid/webkit/WebViewClient;",
                f"L{PACKAGE_NAME.replace('.', '/')}/MainActivity;",
                " Ljava/lang/String;".strip(),
                "V",
                "VI",
                "VL",
                "VZ",
                "Z",
                "canGoBack",
                "goBack",
                "getSettings",
                "loadUrl",
                "onBackPressed",
                "onCreate",
                "requestWindowFeature",
                "setContentView",
                "setDomStorageEnabled",
                "setJavaScriptEnabled",
                "setWebViewClient",
                "webView",
                APP_URL,
            ]
        )
    )
    str_map = {s: i for i, s in enumerate(strings)}

    type_descriptors = sorted(
        [
            "I",
            "V",
            "Z",
            "Landroid/app/Activity;",
            "Landroid/content/Context;",
            "Landroid/os/Bundle;",
            "Landroid/view/View;",
            "Landroid/webkit/WebSettings;",
            "Landroid/webkit/WebView;",
            "Landroid/webkit/WebViewClient;",
            f"L{PACKAGE_NAME.replace('.', '/')}/MainActivity;",
            "Ljava/lang/String;",
        ],
        key=lambda d: str_map[d],
    )
    type_map = {t: i for i, t in enumerate(type_descriptors)}

    # Protos: (shorty, return_type, params_tuple)
    raw_protos = [
        ("V", "V", ()),
        ("Z", "Z", ()),
        ("ZI", "Z", ("I",)),
        ("VL", "V", ("Landroid/content/Context;",)),
        ("VL", "V", ("Landroid/os/Bundle;",)),
        ("VL", "V", ("Landroid/view/View;",)),
        ("VL", "V", ("Landroid/webkit/WebViewClient;",)),
        ("VL", "V", ("Ljava/lang/String;",)),
        ("VZ", "V", ("Z",)),
        ("L", "Landroid/webkit/WebSettings;", ()),
    ]
    # Add "ZI" to strings if not present
    if "ZI" not in str_map:
        strings = sorted(set(strings + ["ZI"]))
        str_map = {s: i for i, s in enumerate(strings)}
        type_descriptors = sorted(type_descriptors, key=lambda d: str_map[d])
        type_map = {t: i for i, t in enumerate(type_descriptors)}

    def proto_sort_key(p):
        shorty, ret, params = p
        return (type_map[ret], [type_map[x] for x in params])

    protos = sorted(raw_protos, key=proto_sort_key)
    proto_map = {(ret, params): i for i, (_, ret, params) in enumerate(protos)}

    # Field: MainActivity.webView : WebView
    main_cls_desc = f"L{PACKAGE_NAME.replace('.', '/')}/MainActivity;"
    fields = [
        (main_cls_desc, "Landroid/webkit/WebView;", "webView"),
    ]

    # Methods: (class_desc, proto_key, name)
    raw_methods = [
        ("Landroid/app/Activity;", ("V", ()), "<init>"),
        ("Landroid/app/Activity;", ("V", ()), "onBackPressed"),
        ("Landroid/app/Activity;", ("V", ("Landroid/os/Bundle;",)), "onCreate"),
        ("Landroid/app/Activity;", ("Z", ("I",)), "requestWindowFeature"),
        ("Landroid/app/Activity;", ("V", ("Landroid/view/View;",)), "setContentView"),
        ("Landroid/webkit/WebSettings;", ("V", ("Z",)), "setDomStorageEnabled"),
        ("Landroid/webkit/WebSettings;", ("V", ("Z",)), "setJavaScriptEnabled"),
        ("Landroid/webkit/WebView;", ("V", ("Landroid/content/Context;",)), "<init>"),
        ("Landroid/webkit/WebView;", ("Z", ()), "canGoBack"),
        ("Landroid/webkit/WebView;", ("Landroid/webkit/WebSettings;", ()), "getSettings"),
        ("Landroid/webkit/WebView;", ("V", ()), "goBack"),
        ("Landroid/webkit/WebView;", ("V", ("Ljava/lang/String;",)), "loadUrl"),
        ("Landroid/webkit/WebView;", ("V", ("Landroid/webkit/WebViewClient;",)), "setWebViewClient"),
        ("Landroid/webkit/WebViewClient;", ("V", ()), "<init>"),
        (main_cls_desc, ("V", ()), "<init>"),
        (main_cls_desc, ("V", ()), "onBackPressed"),
        (main_cls_desc, ("V", ("Landroid/os/Bundle;",)), "onCreate"),
    ]

    def method_sort_key(m):
        cls_d, p_key, name = m
        return (type_map[cls_d], str_map[name], proto_map[p_key])

    methods = sorted(raw_methods, key=method_sort_key)
    method_map = {m: i for i, m in enumerate(methods)}

    # Helper to pack Dalvik 16-bit code units
    def insn_35c(op: int, count: int, method_idx: int, regs: list) -> bytes:
        r = (regs + [0, 0, 0, 0, 0])[:5]
        b0 = op & 0xFF
        b1 = ((count & 0xF) << 4) | (r[4] & 0xF)
        w1 = method_idx & 0xFFFF
        w2 = (r[0] & 0xF) | ((r[1] & 0xF) << 4) | ((r[2] & 0xF) << 8) | ((r[3] & 0xF) << 12)
        return struct.pack("<BBHH", b0, b1, w1, w2)

    # 1) <init>()V:
    # invoke-direct {p0}, Landroid/app/Activity;-><init>()V (0x70)
    # return-void (0x0e)
    m_act_init = method_map[("Landroid/app/Activity;", ("V", ()), "<init>")]
    code_init_insns = insn_35c(0x70, 1, m_act_init, [0]) + struct.pack("<BB", 0x0E, 0x00)
    code_init = struct.pack("<HHHHII", 1, 1, 1, 0, 0, len(code_init_insns) // 2) + code_init_insns

    # 2) onCreate(Bundle)V:
    # Registers: v0, v1, v2 (locals=3), p0=v3 (this), p1=v4 (savedInstanceState) -> registers_size=5
    m_super_oncreate = method_map[("Landroid/app/Activity;", ("V", ("Landroid/os/Bundle;",)), "onCreate")]
    m_req_window = method_map[("Landroid/app/Activity;", ("Z", ("I",)), "requestWindowFeature")]
    m_wv_init = method_map[("Landroid/webkit/WebView;", ("V", ("Landroid/content/Context;",)), "<init>")]
    m_wv_getsettings = method_map[("Landroid/webkit/WebView;", ("Landroid/webkit/WebSettings;", ()), "getSettings")]
    m_ws_setjs = method_map[("Landroid/webkit/WebSettings;", ("V", ("Z",)), "setJavaScriptEnabled")]
    m_ws_setdom = method_map[("Landroid/webkit/WebSettings;", ("V", ("Z",)), "setDomStorageEnabled")]
    m_wvc_init = method_map[("Landroid/webkit/WebViewClient;", ("V", ()), "<init>")]
    m_wv_setclient = method_map[("Landroid/webkit/WebView;", ("V", ("Landroid/webkit/WebViewClient;",)), "setWebViewClient")]
    m_wv_loadurl = method_map[("Landroid/webkit/WebView;", ("V", ("Ljava/lang/String;",)), "loadUrl")]
    m_act_setcontent = method_map[("Landroid/app/Activity;", ("V", ("Landroid/view/View;",)), "setContentView")]

    t_webview = type_map["Landroid/webkit/WebView;"]
    t_webviewclient = type_map["Landroid/webkit/WebViewClient;"]
    s_app_url = str_map[APP_URL]

    oncreate_insns = b"".join(
        [
            # invoke-super {v3, v4}, Activity->onCreate(Bundle)V (0x6f)
            insn_35c(0x6F, 2, m_super_oncreate, [3, 4]),
            # const/4 v0, #1 (0x12, B=1, A=0 -> 0x10)
            struct.pack("<BB", 0x12, 0x10),
            # invoke-virtual {v3, v0}, Activity->requestWindowFeature(I)Z (0x6e)
            insn_35c(0x6E, 2, m_req_window, [3, 0]),
            # new-instance v1, Landroid/webkit/WebView; (0x22, A=1, type=t_webview)
            struct.pack("<BBH", 0x22, 0x01, t_webview),
            # invoke-direct {v1, v3}, WebView-><init>(Context)V (0x70)
            insn_35c(0x70, 2, m_wv_init, [1, 3]),
            # iput-object v1, v3, MainActivity->webView (0x5b, B=3, A=1 -> 0x31, field=0)
            struct.pack("<BBH", 0x5B, 0x31, 0),
            # invoke-virtual {v1}, WebView->getSettings()WebSettings (0x6e)
            insn_35c(0x6E, 1, m_wv_getsettings, [1]),
            # move-result-object v2 (0x0c, A=2)
            struct.pack("<BB", 0x0C, 0x02),
            # invoke-virtual {v2, v0}, WebSettings->setJavaScriptEnabled(Z)V
            insn_35c(0x6E, 2, m_ws_setjs, [2, 0]),
            # invoke-virtual {v2, v0}, WebSettings->setDomStorageEnabled(Z)V
            insn_35c(0x6E, 2, m_ws_setdom, [2, 0]),
            # new-instance v2, Landroid/webkit/WebViewClient;
            struct.pack("<BBH", 0x22, 0x02, t_webviewclient),
            # invoke-direct {v2}, WebViewClient-><init>()V
            insn_35c(0x70, 1, m_wvc_init, [2]),
            # invoke-virtual {v1, v2}, WebView->setWebViewClient(WebViewClient)V
            insn_35c(0x6E, 2, m_wv_setclient, [1, 2]),
            # const-string v2, APP_URL (0x1a, A=2, string=s_app_url)
            struct.pack("<BBH", 0x1A, 0x02, s_app_url),
            # invoke-virtual {v1, v2}, WebView->loadUrl(String)V
            insn_35c(0x6E, 2, m_wv_loadurl, [1, 2]),
            # invoke-virtual {v3, v1}, Activity->setContentView(View)V
            insn_35c(0x6E, 2, m_act_setcontent, [3, 1]),
            # return-void
            struct.pack("<BB", 0x0E, 0x00),
        ]
    )
    code_oncreate = (
        struct.pack("<HHHHII", 5, 2, 2, 0, 0, len(oncreate_insns) // 2) + oncreate_insns
    )

    # 3) onBackPressed()V:
    # Registers: v0, v1 (locals=2), p0=v2 (this) -> registers_size=3
    m_wv_cangoback = method_map[("Landroid/webkit/WebView;", ("Z", ()), "canGoBack")]
    m_wv_goback = method_map[("Landroid/webkit/WebView;", ("V", ()), "goBack")]
    m_super_back = method_map[("Landroid/app/Activity;", ("V", ()), "onBackPressed")]

    onback_insns = b"".join(
        [
            # 0x0000: iget-object v0, v2, MainActivity->webView (0x54, B=2, A=0 -> 0x20, field=0) [2 units]
            struct.pack("<BBH", 0x54, 0x20, 0),
            # 0x0002: if-eqz v0, +10 (to 0x000c) (0x38, A=0, offset=10) [2 units]
            struct.pack("<BBh", 0x38, 0x00, 10),
            # 0x0004: invoke-virtual {v0}, WebView->canGoBack()Z [3 units]
            insn_35c(0x6E, 1, m_wv_cangoback, [0]),
            # 0x0007: move-result v1 (0x0a, A=1) [1 unit]
            struct.pack("<BB", 0x0A, 0x01),
            # 0x0008: if-eqz v1, +4 (to 0x000c) (0x38, A=1, offset=4) [2 units]
            struct.pack("<BBh", 0x38, 0x01, 4),
            # 0x000a: invoke-virtual {v0}, WebView->goBack()V [3 units] -> wait: 0x0004+3=0x0007, +1=0x0008, +2=0x000a, +3=0x000d, +1=0x000e!
            # Let's check exact offsets:
            # 0x0000 (len 2): iget-object
            # 0x0002 (len 2): if-eqz v0, +12 -> jumps to 0x000e
            # 0x0004 (len 3): invoke-virtual canGoBack
            # 0x0007 (len 1): move-result v1
            # 0x0008 (len 2): if-eqz v1, +6 -> jumps to 0x000e
            # 0x000a (len 3): invoke-virtual goBack
            # 0x000d (len 1): return-void
            # 0x000e (len 3): invoke-super onBackPressed
            # 0x0011 (len 1): return-void
        ]
    )
    onback_insns = b"".join(
        [
            struct.pack("<BBH", 0x54, 0x20, 0),            # 0x0000 (2)
            struct.pack("<BBh", 0x38, 0x00, 12),           # 0x0002 (2) -> 0x000e
            insn_35c(0x6E, 1, m_wv_cangoback, [0]),        # 0x0004 (3)
            struct.pack("<BB", 0x0A, 0x01),                # 0x0007 (1)
            struct.pack("<BBh", 0x38, 0x01, 6),            # 0x0008 (2) -> 0x000e
            insn_35c(0x6E, 1, m_wv_goback, [0]),           # 0x000a (3)
            struct.pack("<BB", 0x0E, 0x00),                # 0x000d (1)
            insn_35c(0x6F, 1, m_super_back, [2]),          # 0x000e (3)
            struct.pack("<BB", 0x0E, 0x00),                # 0x0011 (1)
        ]
    )
    code_onback = (
        struct.pack("<HHHHII", 3, 1, 1, 0, 0, len(onback_insns) // 2) + onback_insns
    )

    # Assemble DEX layout
    header_size = 0x70
    string_ids_off = header_size
    type_ids_off = string_ids_off + len(strings) * 4
    proto_ids_off = type_ids_off + len(type_descriptors) * 4
    field_ids_off = proto_ids_off + len(protos) * 12
    method_ids_off = field_ids_off + len(fields) * 8
    class_defs_off = method_ids_off + len(methods) * 8
    data_off = class_defs_off + 32  # 1 class_def = 32 bytes

    data_buf = bytearray()

    def align4():
        while (data_off + len(data_buf)) % 4 != 0:
            data_buf.append(0)

    # 1. type_list items for protos with parameters
    align4()
    type_lists_off = data_off + len(data_buf)
    proto_param_offs = []
    type_list_count = 0
    for _, _, params in protos:
        if not params:
            proto_param_offs.append(0)
        else:
            align4()
            proto_param_offs.append(data_off + len(data_buf))
            type_list_count += 1
            data_buf += struct.pack("<I", len(params))
            for p in params:
                data_buf += struct.pack("<H", type_map[p])

    # 2. code_item section (4-byte aligned)
    align4()
    code_items_off = data_off + len(data_buf)
    code_init_off = data_off + len(data_buf)
    data_buf += code_init
    align4()
    code_onback_off = data_off + len(data_buf)
    data_buf += code_onback
    align4()
    code_oncreate_off = data_off + len(data_buf)
    data_buf += code_oncreate

    # 3. string_data_item section
    string_data_offs = []
    string_data_off_start = data_off + len(data_buf)
    for s in strings:
        string_data_offs.append(data_off + len(data_buf))
        raw = s.encode("utf-8")
        data_buf += uleb128(len(s)) + raw + b"\x00"

    # 4. class_data_item section
    class_data_off = data_off + len(data_buf)
    m_main_init = method_map[(main_cls_desc, ("V", ()), "<init>")]
    m_main_onback = method_map[(main_cls_desc, ("V", ()), "onBackPressed")]
    m_main_oncreate = method_map[(main_cls_desc, ("V", ("Landroid/os/Bundle;",)), "onCreate")]

    class_data_bytes = b"".join(
        [
            uleb128(0),  # static_fields_size = 0
            uleb128(1),  # instance_fields_size = 1 (webView)
            uleb128(1),  # direct_methods_size = 1 (<init>)
            uleb128(2),  # virtual_methods_size = 2 (onBackPressed, onCreate)
            # instance field 0: field_idx_diff=0, access_flags=0x0002 (ACC_PRIVATE)
            uleb128(0) + uleb128(0x0002),
            # direct method 0 (<init>): method_idx_diff, access_flags=0x10001 (PUBLIC|CONSTRUCTOR), code_off
            uleb128(m_main_init) + uleb128(0x10001) + uleb128(code_init_off),
            # virtual method 0 (onBackPressed): method_idx_diff, access_flags=0x0001 (PUBLIC), code_off
            uleb128(m_main_onback) + uleb128(0x0001) + uleb128(code_onback_off),
            # virtual method 1 (onCreate): method_idx_diff, access_flags=0x0004 (PROTECTED), code_off
            uleb128(m_main_oncreate - m_main_onback) + uleb128(0x0004) + uleb128(code_oncreate_off),
        ]
    )
    data_buf += class_data_bytes

    # 5. map_list section (4-byte aligned, at end of file)
    align4()
    map_off = data_off + len(data_buf)
    map_entries = [
        (0x0000, 1, 0),
        (0x0001, len(strings), string_ids_off),
        (0x0002, len(type_descriptors), type_ids_off),
        (0x0003, len(protos), proto_ids_off),
        (0x0004, len(fields), field_ids_off),
        (0x0005, len(methods), method_ids_off),
        (0x0006, 1, class_defs_off),
        (0x1001, type_list_count, type_lists_off),
        (0x2001, 3, code_items_off),
        (0x2002, len(strings), string_data_off_start),
        (0x2000, 1, class_data_off),
        (0x1000, 1, map_off),
    ]
    data_buf += struct.pack("<I", len(map_entries))
    for m_type, m_size, m_offset in map_entries:
        data_buf += struct.pack("<HHII", m_type, 0, m_size, m_offset)

    file_size = data_off + len(data_buf)
    data_size = len(data_buf)

    # Build ID tables
    string_ids_bytes = b"".join(struct.pack("<I", off) for off in string_data_offs)
    type_ids_bytes = b"".join(struct.pack("<I", str_map[t]) for t in type_descriptors)
    proto_ids_bytes = b"".join(
        struct.pack("<III", str_map[shorty], type_map[ret], param_off)
        for (shorty, ret, _), param_off in zip(protos, proto_param_offs)
    )
    field_ids_bytes = b"".join(
        struct.pack("<HHI", type_map[c], type_map[t], str_map[n]) for c, t, n in fields
    )
    method_ids_bytes = b"".join(
        struct.pack("<HHI", type_map[c], proto_map[p], str_map[n]) for c, p, n in methods
    )
    class_defs_bytes = struct.pack(
        "<IIIIIIII",
        type_map[main_cls_desc],             # class_idx
        0x0001,                              # access_flags = ACC_PUBLIC
        type_map["Landroid/app/Activity;"],  # superclass_idx
        0,                                   # interfaces_off
        0xFFFFFFFF,                          # source_file_idx = NO_INDEX
        0,                                   # annotations_off
        class_data_off,                      # class_data_off
        0,                                   # static_values_off
    )

    dex_body_after_header = (
        string_ids_bytes
        + type_ids_bytes
        + proto_ids_bytes
        + field_ids_bytes
        + method_ids_bytes
        + class_defs_bytes
        + bytes(data_buf)
    )

    # Header after magic(8) + checksum(4) + sha1(20) = 80 bytes
    header_rest = struct.pack(
        "<IIIIIIIIIIIIIIIIIIII",
        file_size,
        0x70,            # header_size
        0x12345678,      # endian_tag
        0,               # link_size
        0,               # link_off
        map_off,         # map_off
        len(strings),
        string_ids_off,
        len(type_descriptors),
        type_ids_off,
        len(protos),
        proto_ids_off,
        len(fields),
        field_ids_off,
        len(methods),
        method_ids_off,
        1,               # class_defs_size
        class_defs_off,
        data_size,
        data_off,
    )

    sha1_digest = hashlib.sha1(header_rest + dex_body_after_header).digest()
    adler = zlib.adler32(sha1_digest + header_rest + dex_body_after_header) & 0xFFFFFFFF

    return b"dex\n035\x00" + struct.pack("<I", adler) + sha1_digest + header_rest + dex_body_after_header


# ============================================================================
# 4. APK BUILDER WITH V1 (JAR) AND V2 (APK SIG BLOCK 42) SIGNING
# ============================================================================

def create_zip_entry(filename: str, data: bytes, compress: bool = True, current_offset: int = 0):
    """
    Creates a Local File Header + payload and Central Directory File Header.
    If compress=False, pads the Local File Header extra field so data starts at a 4-byte aligned offset
    (strictly required by Android 11+ for resources.arsc!).
    """
    fn_bytes = filename.encode("utf-8")
    crc = zlib.crc32(data) & 0xFFFFFFFF
    uncomp_size = len(data)

    if compress:
        comp_obj = zlib.compressobj(9, zlib.DEFLATED, -zlib.MAX_WBITS)
        comp_data = comp_obj.compress(data) + comp_obj.flush()
        method = 8
    else:
        comp_data = data
        method = 0

    comp_size = len(comp_data)
    extra = b""
    if not compress:
        # Ensure payload starts at 4-byte boundary (zipalign 4)
        data_start = current_offset + 30 + len(fn_bytes)
        pad = (4 - (data_start % 4)) % 4
        if pad > 0:
            extra = b"\x00" * pad

    dos_time = 0x0000
    dos_date = 0x0021

    lfh = (
        struct.pack(
            "<IHHHHHIIIHH",
            0x04034B50,
            20,
            0,
            method,
            dos_time,
            dos_date,
            crc,
            comp_size,
            uncomp_size,
            len(fn_bytes),
            len(extra),
        )
        + fn_bytes
        + extra
        + comp_data
    )

    cdh = (
        struct.pack(
            "<IHHHHHHIIIHHHHHII",
            0x02014B50,
            20,
            20,
            0,
            method,
            dos_time,
            dos_date,
            crc,
            comp_size,
            uncomp_size,
            len(fn_bytes),
            0,
            0,
            0,
            0,
            0,
            current_offset,
        )
        + fn_bytes
    )

    return lfh, cdh


def compute_apk_v2_digest_sha256(sections: list) -> bytes:
    """
    Computes the APK Signature Scheme v2 content digest (CHUNKED_SHA256, ID 0x0103)
    over the 3 ZIP sections: [before_apk_sig_block, central_directory, eocd_with_cd_offset_modified].
    """
    chunk_size = 1024 * 1024  # 1 MiB
    chunk_digests = []
    for sec in sections:
        pos = 0
        while pos < len(sec):
            chunk = sec[pos : pos + chunk_size]
            pos += chunk_size
            h = hashlib.sha256()
            h.update(b"\xa5" + struct.pack("<I", len(chunk)))
            h.update(chunk)
            chunk_digests.append(h.digest())

    top = hashlib.sha256()
    top.update(b"\x5a" + struct.pack("<I", len(chunk_digests)))
    for d in chunk_digests:
        top.update(d)
    return top.digest()


def build_signed_apk(output_path: str, icon_path: str):
    axml_bytes = build_axml()
    arsc_bytes = build_resources_arsc()
    dex_bytes = build_classes_dex()
    with open(icon_path, "rb") as f:
        icon_bytes = f.read()

    with tempfile.TemporaryDirectory() as tmpdir:
        key_pem = os.path.join(tmpdir, "key.pem")
        cert_pem = os.path.join(tmpdir, "cert.pem")
        cert_der = os.path.join(tmpdir, "cert.der")

        # Generate 2048-bit RSA signing key and X.509 certificate
        subprocess.run(
            [
                "openssl",
                "req",
                "-x509",
                "-newkey",
                "rsa:2048",
                "-nodes",
                "-keyout",
                key_pem,
                "-out",
                cert_pem,
                "-days",
                "10000",
                "-subj",
                "/CN=evaad Android Release/O=evaad/C=US",
            ],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        subprocess.run(
            ["openssl", "x509", "-in", cert_pem, "-outform", "DER", "-out", cert_der],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )

        with open(cert_der, "rb") as f:
            cert_der_bytes = f.read()

        # Core APK entries
        core_files = [
            ("AndroidManifest.xml", axml_bytes, True),
            ("resources.arsc", arsc_bytes, False),  # Uncompressed + 4-byte aligned
            ("classes.dex", dex_bytes, True),
            ("res/drawable/icon.png", icon_bytes, False),
        ]

        # Build v1 JAR signature files (META-INF/MANIFEST.MF, CERT.SF, CERT.RSA)
        import base64

        mf_lines = [
            "Manifest-Version: 1.0",
            "Created-By: 1.0 (evaad Android Builder)",
            "",
        ]
        sf_entry_chunks = []

        for fname, fdata, _ in core_files:
            b64_digest = base64.b64encode(hashlib.sha256(fdata).digest()).decode("ascii")
            entry_block = f"Name: {fname}\r\nSHA-256-Digest: {b64_digest}\r\n\r\n"
            mf_lines.append(entry_block.rstrip("\r\n"))
            mf_lines.append("")
            sf_d = base64.b64encode(hashlib.sha256(entry_block.encode("utf-8")).digest()).decode(
                "ascii"
            )
            sf_entry_chunks.append(f"Name: {fname}\r\nSHA-256-Digest: {sf_d}\r\n\r\n")

        manifest_mf_bytes = ("\r\n".join(mf_lines)).encode("utf-8")
        mf_main_digest = base64.b64encode(hashlib.sha256(manifest_mf_bytes).digest()).decode(
            "ascii"
        )
        cert_sf_header = (
            "Signature-Version: 1.0\r\n"
            "Created-By: 1.0 (evaad Android Builder)\r\n"
            f"SHA-256-Digest-Manifest: {mf_main_digest}\r\n"
            "X-Android-APK-Signed: 2\r\n\r\n"
        )
        cert_sf_bytes = (cert_sf_header + "".join(sf_entry_chunks)).encode("utf-8")

        sf_path = os.path.join(tmpdir, "CERT.SF")
        rsa_path = os.path.join(tmpdir, "CERT.RSA")
        with open(sf_path, "wb") as f:
            f.write(cert_sf_bytes)

        subprocess.run(
            [
                "openssl",
                "cms",
                "-sign",
                "-binary",
                "-noattr",
                "-in",
                sf_path,
                "-signer",
                cert_pem,
                "-inkey",
                key_pem,
                "-outform",
                "DER",
                "-out",
                rsa_path,
                "-md",
                "sha256",
            ],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        with open(rsa_path, "rb") as f:
            cert_rsa_bytes = f.read()

        all_files = core_files + [
            ("META-INF/MANIFEST.MF", manifest_mf_bytes, True),
            ("META-INF/CERT.SF", cert_sf_bytes, True),
            ("META-INF/CERT.RSA", cert_rsa_bytes, True),
        ]

        lfh_list = []
        cdh_list = []
        offset = 0
        for fname, fdata, comp in all_files:
            lfh, cdh = create_zip_entry(fname, fdata, compress=comp, current_offset=offset)
            lfh_list.append(lfh)
            cdh_list.append(cdh)
            offset += len(lfh)

        before_cd = b"".join(lfh_list)
        central_dir = b"".join(cdh_list)
        cd_offset_original = len(before_cd)
        cd_size = len(central_dir)

        eocd_for_digest = struct.pack(
            "<IHHHHIIH",
            0x06054B50,
            0,
            0,
            len(all_files),
            len(all_files),
            cd_size,
            cd_offset_original,
            0,
        )

        # Compute APK Signature Scheme v2 digest (0x0103 = RSASSA-PKCS1-v1_5 with SHA256)
        v2_digest = compute_apk_v2_digest_sha256([before_cd, central_dir, eocd_for_digest])

        def len_prefixed(b: bytes) -> bytes:
            return struct.pack("<I", len(b)) + b

        # Digests sequence: (algorithm_id = 0x0103, digest)
        digest_entry = len_prefixed(struct.pack("<I", 0x0103) + len_prefixed(v2_digest))
        digests_seq = len_prefixed(digest_entry)

        # Certificates sequence
        certs_seq = len_prefixed(len_prefixed(cert_der_bytes))

        # Additional attributes (empty)
        attrs_seq = len_prefixed(b"")

        signed_data = digests_seq + certs_seq + attrs_seq

        # Sign signed_data with RSA-SHA256 using OpenSSL
        sd_path = os.path.join(tmpdir, "signed_data.bin")
        sig_path = os.path.join(tmpdir, "sig.bin")
        pub_der = os.path.join(tmpdir, "pub.der")

        with open(sd_path, "wb") as f:
            f.write(signed_data)

        subprocess.run(
            ["openssl", "dgst", "-sha256", "-sign", key_pem, "-out", sig_path, sd_path],
            check=True,
        )
        subprocess.run(
            ["openssl", "pkey", "-in", key_pem, "-pubout", "-outform", "DER", "-out", pub_der],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )

        with open(sig_path, "rb") as f:
            sig_bytes = f.read()
        with open(pub_der, "rb") as f:
            pub_key_bytes = f.read()

        # Signatures sequence: (algorithm_id = 0x0103, signature)
        sig_entry = len_prefixed(struct.pack("<I", 0x0103) + len_prefixed(sig_bytes))
        sigs_seq = len_prefixed(sig_entry)

        # Signer block: signed_data + signatures + public_key
        signer_block = len_prefixed(
            len_prefixed(signed_data) + sigs_seq + len_prefixed(pub_key_bytes)
        )
        v2_scheme_value = len_prefixed(signer_block)

        # ID-value pair for APK Signature Scheme v2 (ID = 0x7109871a)
        v2_pair_payload = struct.pack("<I", 0x7109871A) + v2_scheme_value
        v2_pair = struct.pack("<Q", len(v2_pair_payload)) + v2_pair_payload

        # Pad APK Signing Block to multiple of 4096 bytes if desired, or standard 8-byte alignment
        pairs_all = v2_pair
        block_size_field = len(pairs_all) + 8 + 16  # 8 (second size) + 16 (magic)
        apk_sig_block = (
            struct.pack("<Q", block_size_field)
            + pairs_all
            + struct.pack("<Q", block_size_field)
            + b"APK Sig Block 42"
        )

        new_cd_offset = cd_offset_original + len(apk_sig_block)
        final_eocd = struct.pack(
            "<IHHHHIIH",
            0x06054B50,
            0,
            0,
            len(all_files),
            len(all_files),
            cd_size,
            new_cd_offset,
            0,
        )

        os.makedirs(os.path.dirname(output_path), exist_ok=True)
        with open(output_path, "wb") as f:
            f.write(before_cd)
            f.write(apk_sig_block)
            f.write(central_dir)
            f.write(final_eocd)

    print(f"Successfully generated signed Android APK: {output_path} ({os.path.getsize(output_path)} bytes)")


if __name__ == "__main__":
    root_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    icon_file = os.path.join(root_dir, "public", "pwa-192x192.png")
    out_apk = os.path.join(root_dir, "public", "evaad.apk")
    build_signed_apk(out_apk, icon_file)
