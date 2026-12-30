{
    "patcher": {
        "fileversion": 1,
        "appversion": {
            "major": 9,
            "minor": 1,
            "revision": 5,
            "architecture": "x64",
            "modernui": 1
        },
        "classnamespace": "box",
        "rect": [
            120.0,
            120.0,
            720.0,
            500.0
        ],
        "boxes": [
            {
                "box": {
                    "id": "c1",
                    "maxclass": "comment",
                    "numinlets": 1,
                    "numoutlets": 0,
                    "patching_rect": [
                        29.0,
                        21.0,
                        560.0,
                        20.0
                    ],
                    "text": "mx-kernel notebook: cells are JavaScript, run by [v8] (needs Max 9)",
                    "fontface": 1
                }
            },
            {
                "box": {
                    "id": "c2",
                    "maxclass": "comment",
                    "numinlets": 1,
                    "numoutlets": 0,
                    "patching_rect": [
                        29.0,
                        51.0,
                        560.0,
                        20.0
                    ],
                    "text": "1. Send 'start'   2. Terminal: make connect NAME=notebook   3. Run cells there"
                }
            },
            {
                "box": {
                    "id": "c3",
                    "maxclass": "comment",
                    "numinlets": 1,
                    "numoutlets": 0,
                    "patching_rect": [
                        29.0,
                        81.0,
                        620.0,
                        20.0
                    ],
                    "text": "JavaScript:   p.newdefault(450, 300, 'cycle~', 440)      ('p' is this patcher)"
                }
            },
            {
                "box": {
                    "id": "c4",
                    "maxclass": "comment",
                    "numinlets": 1,
                    "numoutlets": 0,
                    "patching_rect": [
                        29.0,
                        101.0,
                        620.0,
                        20.0
                    ],
                    "text": "%max: messages to Max.   %script: [thispatcher] script messages.   One per line; an empty line ends."
                }
            },
            {
                "box": {
                    "id": "c5",
                    "maxclass": "comment",
                    "numinlets": 1,
                    "numoutlets": 0,
                    "patching_rect": [
                        29.0,
                        121.0,
                        620.0,
                        20.0
                    ],
                    "text": "A cell that never finishes, such as while(true){}, freezes Max."
                }
            },
            {
                "box": {
                    "id": "m-start",
                    "maxclass": "message",
                    "numinlets": 2,
                    "numoutlets": 1,
                    "patching_rect": [
                        250.0,
                        190.0,
                        40.0,
                        22.0
                    ],
                    "outlettype": [
                        ""
                    ],
                    "text": "start"
                }
            },
            {
                "box": {
                    "id": "m-stop",
                    "maxclass": "message",
                    "numinlets": 2,
                    "numoutlets": 1,
                    "patching_rect": [
                        300.0,
                        190.0,
                        40.0,
                        22.0
                    ],
                    "outlettype": [
                        ""
                    ],
                    "text": "stop"
                }
            },
            {
                "box": {
                    "id": "k",
                    "maxclass": "newobj",
                    "numinlets": 1,
                    "numoutlets": 2,
                    "patching_rect": [
                        50.0,
                        240.0,
                        300.0,
                        22.0
                    ],
                    "outlettype": [
                        "",
                        ""
                    ],
                    "text": "kernel @name notebook @timeout 30"
                }
            },
            {
                "box": {
                    "id": "rc",
                    "maxclass": "newobj",
                    "numinlets": 2,
                    "numoutlets": 2,
                    "patching_rect": [
                        50.0,
                        280.0,
                        70.0,
                        22.0
                    ],
                    "outlettype": [
                        "",
                        ""
                    ],
                    "text": "route code"
                }
            },
            {
                "box": {
                    "id": "rid",
                    "maxclass": "newobj",
                    "numinlets": 2,
                    "numoutlets": 2,
                    "patching_rect": [
                        331.0,
                        280.0,
                        60.0,
                        22.0
                    ],
                    "outlettype": [
                        "",
                        ""
                    ],
                    "text": "route cell"
                }
            },
            {
                "box": {
                    "id": "pid",
                    "maxclass": "newobj",
                    "numinlets": 1,
                    "numoutlets": 1,
                    "patching_rect": [
                        331.0,
                        310.0,
                        75.0,
                        22.0
                    ],
                    "outlettype": [
                        ""
                    ],
                    "text": "prepend cell"
                }
            },
            {
                "box": {
                    "id": "v8",
                    "maxclass": "newobj",
                    "numinlets": 1,
                    "numoutlets": 2,
                    "patching_rect": [
                        50.0,
                        350.0,
                        130.0,
                        22.0
                    ],
                    "outlettype": [
                        "",
                        ""
                    ],
                    "text": "v8 kernel-repl.js",
                    "saved_object_attributes": {
                        "parameter_enable": 0
                    }
                }
            },
            {
                "box": {
                    "id": "tp",
                    "maxclass": "newobj",
                    "numinlets": 1,
                    "numoutlets": 2,
                    "patching_rect": [
                        161.0,
                        390.0,
                        75.0,
                        22.0
                    ],
                    "outlettype": [
                        "",
                        ""
                    ],
                    "text": "thispatcher",
                    "save": [
                        "#N",
                        "thispatcher",
                        ";",
                        "#Q",
                        "end",
                        ";"
                    ]
                }
            }
        ],
        "lines": [
            {
                "patchline": {
                    "source": [
                        "m-start",
                        0
                    ],
                    "destination": [
                        "k",
                        0
                    ]
                }
            },
            {
                "patchline": {
                    "source": [
                        "m-stop",
                        0
                    ],
                    "destination": [
                        "k",
                        0
                    ]
                }
            },
            {
                "patchline": {
                    "source": [
                        "k",
                        0
                    ],
                    "destination": [
                        "rc",
                        0
                    ]
                }
            },
            {
                "patchline": {
                    "source": [
                        "k",
                        1
                    ],
                    "destination": [
                        "rid",
                        0
                    ]
                }
            },
            {
                "patchline": {
                    "source": [
                        "rc",
                        0
                    ],
                    "destination": [
                        "v8",
                        0
                    ]
                }
            },
            {
                "patchline": {
                    "source": [
                        "rid",
                        0
                    ],
                    "destination": [
                        "pid",
                        0
                    ]
                }
            },
            {
                "patchline": {
                    "source": [
                        "pid",
                        0
                    ],
                    "destination": [
                        "v8",
                        0
                    ]
                }
            },
            {
                "patchline": {
                    "source": [
                        "v8",
                        0
                    ],
                    "destination": [
                        "k",
                        0
                    ],
                    "midpoints": [
                        59.5,
                        382.0,
                        24.0,
                        382.0,
                        24.0,
                        230.0,
                        59.5,
                        230.0
                    ]
                }
            },
            {
                "patchline": {
                    "source": [
                        "v8",
                        1
                    ],
                    "destination": [
                        "tp",
                        0
                    ]
                }
            }
        ]
    }
}
