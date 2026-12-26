# Fixed catalog audit for #7

The registration in [subjects.json](../contract/subjects.json) covers 200 unique subjects, 316 input declarations across the first 72 subjects and 396 named connections. This snapshot contains zero production cells and zero admissions. Release stays on HOLD.

## Work list

Run these from the trusted checkout. The first command emits all 40 assignments as JSON keyed by V number. The second prints just the 50 repository paths for one assignment. Neither command reads or writes artwork.

```sh
node tools/contract/catalog.js
node tools/contract/catalog.js V001
node --test tools/contract/catalog.test.js
```

The [work list](../tools/contract/catalog.js) and [intake](../contract/README.md) share one ordered registration and path generator. Each pair covers ten consecutive subjects. For branch names, lowercase the assignment after `art/`, as in `art/v001`. Keep the work list derived. Artists edit only their own cell files.

## Verification

The approved source snapshot contained 50,605 bytes with SHA-256 `d531a166a0fbfe181b40ec8c26484c8ba569158d23707ca18b99e66130402fab`. An independent comparison read the 20 tables in order, checked each pair heading and ten-row count, and reconstructed the seven source fields from each registered subject. It compared exact strings including Japanese and English names joined with ` / `, dimensions joined with ×, input order or the em dash, anchor order and percentages, and the Japanese composition in `description.ja`. English descriptions, search aliases, features and uses are editorial additions. Natural aspect follows width divided by height.

The comparison took the two ordered family lists directly from the tone table and crossed each with the corresponding ten source IDs. All 40 ordered lists matched the command output with 50 paths apiece and 2,000 distinct paths in total. The SHA-256 of the repository paths in V001 through V040 order, each followed by LF, is `ddfb5eb50ab16d9e04ed7bcc867d1036cb7e133834796717b9e4db944f9c4e60`.

## Compatibility review before drawing

- [Task 02 inputs](../tools/contract/inputs.js) supply the public presets, ranges and options. The source fixes input names and dimensions. Private renderer behavior and migration remain unverified.
- For `arrow-curved`, start and tip are separate resolved anchors. External placement moves the arrow. The fixed input list has no independent endpoint overrides. For `inner-corners`, read all four transformed corners from the inner region. The named point marks its origin. Static percentages are exact in v1, so drawings must align their visual contacts with those positions.
- Across 31 subjects there are 43 continuous numeric controls excluding font size. Pixel shape coordinates must be integral, while v1 supports affine numeric bindings and reserves lookups for discrete inputs. For example, a legal arrow thickness of 2.5 used directly as a filled step height fails the grid rule. Curvature, burst depth and corner radius also need a rounding policy. Passing sampled extremes cannot prove valid intermediate geometry. Resolve this in the shared contract before relying on pixel submissions. Keep all declared controls and ranges intact.
- `highlight-bar` and `ribbon-flat` allow height up to twice the baseline. The viewBox stays fixed, so using that maximum directly as the painted height would overflow. Confirm the intended mapping before production.

## Row comparison

Each row gives the source ordinal, assignment pair, ID, seven mismatch counts in source order (ID, bilingual name, category, dimensions, inputs, anchors, composition), and the number of matching paths. Counts refer to planned paths only.

```text
001 V001/V002 cta-pill                       0 0 0 0 0 0 0 10
002 V001/V002 cta-outlined                   0 0 0 0 0 0 0 10
003 V001/V002 icon-badge                     0 0 0 0 0 0 0 10
004 V001/V002 label-badge                    0 0 0 0 0 0 0 10
005 V001/V002 pill-badge                     0 0 0 0 0 0 0 10
006 V001/V002 tag                            0 0 0 0 0 0 0 10
007 V001/V002 label-rounded-pill             0 0 0 0 0 0 0 10
008 V001/V002 label-sharp-rect               0 0 0 0 0 0 0 10
009 V001/V002 label-price-tag                0 0 0 0 0 0 0 10
010 V001/V002 label-folder-tab               0 0 0 0 0 0 0 10
011 V003/V004 label-corner-tag               0 0 0 0 0 0 0 10
012 V003/V004 label-overline-kicker          0 0 0 0 0 0 0 10
013 V003/V004 burst-spiky                    0 0 0 0 0 0 0 10
014 V003/V004 seal-scalloped                 0 0 0 0 0 0 0 10
015 V003/V004 stamp-circular                 0 0 0 0 0 0 0 10
016 V003/V004 badge-new-burst                0 0 0 0 0 0 0 10
017 V003/V004 seal-free-pro                  0 0 0 0 0 0 0 10
018 V003/V004 badge-verified-check           0 0 0 0 0 0 0 10
019 V003/V004 step-circle-filled             0 0 0 0 0 0 0 10
020 V003/V004 step-circle-outline            0 0 0 0 0 0 0 10
021 V005/V006 step-fraction-badge            0 0 0 0 0 0 0 10
022 V005/V006 step-chapter-tab               0 0 0 0 0 0 0 10
023 V005/V006 step-episode-badge             0 0 0 0 0 0 0 10
024 V005/V006 step-checklist-row             0 0 0 0 0 0 0 10
025 V005/V006 info-box                       0 0 0 0 0 0 0 10
026 V005/V006 quote-block                    0 0 0 0 0 0 0 10
027 V005/V006 speech-bubble                  0 0 0 0 0 0 0 10
028 V005/V006 bubble-rounded-comic           0 0 0 0 0 0 0 10
029 V005/V006 bubble-rect-caption            0 0 0 0 0 0 0 10
030 V005/V006 bubble-burst                   0 0 0 0 0 0 0 10
031 V007/V008 bubble-thought                 0 0 0 0 0 0 0 10
032 V007/V008 bubble-outline                 0 0 0 0 0 0 0 10
033 V007/V008 bubble-pointer-label           0 0 0 0 0 0 0 10
034 V007/V008 quote-mark-giant               0 0 0 0 0 0 0 10
035 V007/V008 quote-card                     0 0 0 0 0 0 0 10
036 V007/V008 quote-side-bar                 0 0 0 0 0 0 0 10
037 V007/V008 quote-ribbon                   0 0 0 0 0 0 0 10
038 V007/V008 quote-bubble                   0 0 0 0 0 0 0 10
039 V007/V008 quote-attribution-chip         0 0 0 0 0 0 0 10
040 V007/V008 fukidashi                      0 0 0 0 0 0 0 10
041 V009/V010 arrow                          0 0 0 0 0 0 0 10
042 V009/V010 arrow-straight                 0 0 0 0 0 0 0 10
043 V009/V010 arrow-curved                   0 0 0 0 0 0 0 10
044 V009/V010 arrow-elbow                    0 0 0 0 0 0 0 10
045 V009/V010 arrow-loop                     0 0 0 0 0 0 0 10
046 V009/V010 arrow-scribble                 0 0 0 0 0 0 0 10
047 V009/V010 arrow-chevron                  0 0 0 0 0 0 0 10
048 V009/V010 highlight-bar                  0 0 0 0 0 0 0 10
049 V009/V010 highlight-circle               0 0 0 0 0 0 0 10
050 V009/V010 highlight-oval                 0 0 0 0 0 0 0 10
051 V011/V012 highlight-box                  0 0 0 0 0 0 0 10
052 V011/V012 highlight-corners              0 0 0 0 0 0 0 10
053 V011/V012 highlight-underline            0 0 0 0 0 0 0 10
054 V011/V012 highlight-swipe                0 0 0 0 0 0 0 10
055 V011/V012 ribbon-flat                    0 0 0 0 0 0 0 10
056 V011/V012 ribbon-folded                  0 0 0 0 0 0 0 10
057 V011/V012 ribbon-double                  0 0 0 0 0 0 0 10
058 V011/V012 ribbon-corner                  0 0 0 0 0 0 0 10
059 V011/V012 ribbon-bookmark-tab            0 0 0 0 0 0 0 10
060 V011/V012 ribbon-ticket                  0 0 0 0 0 0 0 10
061 V013/V014 frame-rounded                  0 0 0 0 0 0 0 10
062 V013/V014 frame-dashed                   0 0 0 0 0 0 0 10
063 V013/V014 frame-polaroid                 0 0 0 0 0 0 0 10
064 V013/V014 frame-browser-window           0 0 0 0 0 0 0 10
065 V013/V014 frame-speech-bubble            0 0 0 0 0 0 0 10
066 V013/V014 frame-corner-brackets          0 0 0 0 0 0 0 10
067 V013/V014 note-sticky                    0 0 0 0 0 0 0 10
068 V013/V014 note-folded-corner             0 0 0 0 0 0 0 10
069 V013/V014 note-tape                      0 0 0 0 0 0 0 10
070 V013/V014 note-memo-card                 0 0 0 0 0 0 0 10
071 V015/V016 note-clipboard                 0 0 0 0 0 0 0 10
072 V015/V016 note-scribble-ring             0 0 0 0 0 0 0 10
073 V015/V016 olive-spray                    0 0 0 0 0 0 0 10
074 V015/V016 unfurling-fern                 0 0 0 0 0 0 0 10
075 V015/V016 poppy-pair                     0 0 0 0 0 0 0 10
076 V015/V016 split-monstera                 0 0 0 0 0 0 0 10
077 V015/V016 lotus-pond                     0 0 0 0 0 0 0 10
078 V015/V016 seeded-dandelion               0 0 0 0 0 0 0 10
079 V015/V016 acorn-cluster                  0 0 0 0 0 0 0 10
080 V015/V016 bamboo-grove                   0 0 0 0 0 0 0 10
081 V017/V018 pine-cone-bough                0 0 0 0 0 0 0 10
082 V017/V018 citrus-cross-section           0 0 0 0 0 0 0 10
083 V017/V018 potted-agave                   0 0 0 0 0 0 0 10
084 V017/V018 hanging-wisteria               0 0 0 0 0 0 0 10
085 V017/V018 wheat-sheaf                    0 0 0 0 0 0 0 10
086 V017/V018 mushroom-log                   0 0 0 0 0 0 0 10
087 V017/V018 willow-canopy                  0 0 0 0 0 0 0 10
088 V017/V018 kelp-fronds                    0 0 0 0 0 0 0 10
089 V017/V018 banking-swallow                0 0 0 0 0 0 0 10
090 V017/V018 leaping-hare                   0 0 0 0 0 0 0 10
091 V019/V020 curled-fox                     0 0 0 0 0 0 0 10
092 V019/V020 heron-in-reeds                 0 0 0 0 0 0 0 10
093 V019/V020 otter-afloat                   0 0 0 0 0 0 0 10
094 V019/V020 humpback-breach                0 0 0 0 0 0 0 10
095 V019/V020 koi-turn                       0 0 0 0 0 0 0 10
096 V019/V020 jellyfish-drift                0 0 0 0 0 0 0 10
097 V019/V020 manta-glide                    0 0 0 0 0 0 0 10
098 V019/V020 moth-at-rest                   0 0 0 0 0 0 0 10
099 V019/V020 bee-approach                   0 0 0 0 0 0 0 10
100 V019/V020 climbing-gecko                 0 0 0 0 0 0 0 10
101 V021/V022 penguin-huddle                 0 0 0 0 0 0 0 10
102 V021/V022 galloping-horse                0 0 0 0 0 0 0 10
103 V021/V022 stretching-cat                 0 0 0 0 0 0 0 10
104 V021/V022 arboreal-sloth                 0 0 0 0 0 0 0 10
105 V021/V022 anvil-cloud                    0 0 0 0 0 0 0 10
106 V021/V022 rain-curtain                   0 0 0 0 0 0 0 10
107 V021/V022 double-rainbow                 0 0 0 0 0 0 0 10
108 V021/V022 moon-halo                      0 0 0 0 0 0 0 10
109 V021/V022 aurora-curtain                 0 0 0 0 0 0 0 10
110 V021/V022 comet-trail                    0 0 0 0 0 0 0 10
111 V023/V024 meteor-shower                  0 0 0 0 0 0 0 10
112 V023/V024 ringed-planet                  0 0 0 0 0 0 0 10
113 V023/V024 eclipse-corona                 0 0 0 0 0 0 0 10
114 V023/V024 lunar-cycle                    0 0 0 0 0 0 0 10
115 V023/V024 sunshafts                      0 0 0 0 0 0 0 10
116 V023/V024 galaxy-arms                    0 0 0 0 0 0 0 10
117 V023/V024 tornado-funnel                 0 0 0 0 0 0 0 10
118 V023/V024 lenticular-stack               0 0 0 0 0 0 0 10
119 V023/V024 forked-lightning               0 0 0 0 0 0 0 10
120 V023/V024 frost-crystals                 0 0 0 0 0 0 0 10
121 V025/V026 alpine-pass                    0 0 0 0 0 0 0 10
122 V025/V026 terraced-paddies               0 0 0 0 0 0 0 10
123 V025/V026 river-delta                    0 0 0 0 0 0 0 10
124 V025/V026 sea-arch                       0 0 0 0 0 0 0 10
125 V025/V026 sand-dunes                     0 0 0 0 0 0 0 10
126 V025/V026 waterfall-pool                 0 0 0 0 0 0 0 10
127 V025/V026 volcano-plume                  0 0 0 0 0 0 0 10
128 V025/V026 tide-pools                     0 0 0 0 0 0 0 10
129 V025/V026 mangrove-roots                 0 0 0 0 0 0 0 10
130 V025/V026 canyon-bend                    0 0 0 0 0 0 0 10
131 V027/V028 iceberg-cutaway                0 0 0 0 0 0 0 10
132 V027/V028 limestone-cave                 0 0 0 0 0 0 0 10
133 V027/V028 pine-islet                     0 0 0 0 0 0 0 10
134 V027/V028 tea-hills                      0 0 0 0 0 0 0 10
135 V027/V028 crater-lake                    0 0 0 0 0 0 0 10
136 V027/V028 ocean-breaker                  0 0 0 0 0 0 0 10
137 V027/V028 corner-bakery                  0 0 0 0 0 0 0 10
138 V027/V028 railway-platform               0 0 0 0 0 0 0 10
139 V027/V028 hilltop-beacon                 0 0 0 0 0 0 0 10
140 V027/V028 glass-conservatory             0 0 0 0 0 0 0 10
141 V029/V030 suspension-span                0 0 0 0 0 0 0 10
142 V029/V030 canal-houses                   0 0 0 0 0 0 0 10
143 V029/V030 observatory-dome               0 0 0 0 0 0 0 10
144 V029/V030 water-tower                    0 0 0 0 0 0 0 10
145 V029/V030 market-arcade                  0 0 0 0 0 0 0 10
146 V029/V030 tile-roof-gate                 0 0 0 0 0 0 0 10
147 V029/V030 garden-gazebo                  0 0 0 0 0 0 0 10
148 V029/V030 brick-kiln                     0 0 0 0 0 0 0 10
149 V029/V030 stone-aqueduct                 0 0 0 0 0 0 0 10
150 V029/V030 library-stacks                 0 0 0 0 0 0 0 10
151 V031/V032 spiral-staircase               0 0 0 0 0 0 0 10
152 V031/V032 floating-hut                   0 0 0 0 0 0 0 10
153 V031/V032 open-suitcase                  0 0 0 0 0 0 0 10
154 V031/V032 loaded-bicycle                 0 0 0 0 0 0 0 10
155 V031/V032 sailing-dinghy                 0 0 0 0 0 0 0 10
156 V031/V032 air-balloon                    0 0 0 0 0 0 0 10
157 V031/V032 cable-car                      0 0 0 0 0 0 0 10
158 V031/V032 foldout-map                    0 0 0 0 0 0 0 10
159 V031/V032 picnic-basket                  0 0 0 0 0 0 0 10
160 V031/V032 trekking-pack                  0 0 0 0 0 0 0 10
161 V033/V034 field-camera                   0 0 0 0 0 0 0 10
162 V033/V034 folding-kayak                  0 0 0 0 0 0 0 10
163 V033/V034 alpine-tent                    0 0 0 0 0 0 0 10
164 V033/V034 steam-locomotive               0 0 0 0 0 0 0 10
165 V033/V034 roadside-van                   0 0 0 0 0 0 0 10
166 V033/V034 postcard-stack                 0 0 0 0 0 0 0 10
167 V033/V034 paper-kite                     0 0 0 0 0 0 0 10
168 V033/V034 field-sketchbook               0 0 0 0 0 0 0 10
169 V033/V034 woven-knot                     0 0 0 0 0 0 0 10
170 V033/V034 mobius-band                    0 0 0 0 0 0 0 10
171 V035/V036 orbital-cage                   0 0 0 0 0 0 0 10
172 V035/V036 concertina-fan                 0 0 0 0 0 0 0 10
173 V035/V036 guilloche-lace                 0 0 0 0 0 0 0 10
174 V035/V036 faceted-rosette                0 0 0 0 0 0 0 10
175 V035/V036 offset-stairs                  0 0 0 0 0 0 0 10
176 V035/V036 perforated-sheet               0 0 0 0 0 0 0 10
177 V035/V036 forked-river-lines             0 0 0 0 0 0 0 10
178 V035/V036 nested-portals                 0 0 0 0 0 0 0 10
179 V035/V036 radial-ticks                   0 0 0 0 0 0 0 10
180 V035/V036 pebble-balance                 0 0 0 0 0 0 0 10
181 V037/V038 tangent-circles                0 0 0 0 0 0 0 10
182 V037/V038 split-disc                     0 0 0 0 0 0 0 10
183 V037/V038 folded-pinwheel                0 0 0 0 0 0 0 10
184 V037/V038 pendant-fringe                 0 0 0 0 0 0 0 10
185 V037/V038 dry-brush-bank                 0 0 0 0 0 0 0 10
186 V037/V038 blotted-pool                   0 0 0 0 0 0 0 10
187 V037/V038 halftone-wedge                 0 0 0 0 0 0 0 10
188 V037/V038 torn-paper-edge                0 0 0 0 0 0 0 10
189 V037/V038 misregistered-target           0 0 0 0 0 0 0 10
190 V037/V038 woodcut-rays                   0 0 0 0 0 0 0 10
191 V039/V040 riso-speckle                   0 0 0 0 0 0 0 10
192 V039/V040 roller-skip                    0 0 0 0 0 0 0 10
193 V039/V040 crosshatch-shadow              0 0 0 0 0 0 0 10
194 V039/V040 paper-marbling                 0 0 0 0 0 0 0 10
195 V039/V040 fold-crease-grid               0 0 0 0 0 0 0 10
196 V039/V040 binder-perforation             0 0 0 0 0 0 0 10
197 V039/V040 carbon-smudge                  0 0 0 0 0 0 0 10
198 V039/V040 linocut-scales                 0 0 0 0 0 0 0 10
199 V039/V040 coffee-tide-mark               0 0 0 0 0 0 0 10
200 V039/V040 overprint-swatches             0 0 0 0 0 0 0 10
```
