"""Synthetic package probes. No catalog IDs, staged sources or receipts."""
from check import FAMILIES


def probes():
    subjects, entries = [], []
    for key in ['probe-strip', 'probe-tall']:
        band = key == 'probe-strip'
        height = 40 if band else 160
        subject = dict(id=key, createdDate='2024-02-29', updatedDate='2024-03-01',
                       category='fixture', width=120, height=height,
                       name=dict(en=key, ja='テスト' if band else '縦長'),
                       description=dict(en='synthetic', ja='試験'),
                       aliases=dict(en=['example'], ja=['サンプル']),
                       features=dict(en=['mark'], ja=['印']), uses=dict(en=['layout'], ja=['配置']),
                       connections=[['end']], parameters={})
        if band:
            subject['parameters'] = {
                'height': dict(type='number', min=24, default=40, max=80),
                'label': dict(type='text', min=0, default='OK 試験', max=96),
                'color': dict(type='color', default='#196fa1')}
        subjects.append(subject)
        for i, family in enumerate(FAMILIES):
            y = dict(input='height', scale=.5) if band else 80
            nodes = [dict(kind='rect', x=i, y=0, width=120-i,
                          height=dict(input='height') if band else height, rx=0, fill='ink')]
            cell = dict(id=key, family=family, author='Test suite', origin='Synthetic probe',
                        license='MIT', palette=dict(ink='#332e28'), anchors=dict(end=[120, y]),
                        nodes=nodes, regions={})
            if band:
                cell['palette']['label'] = dict(input='color')
                cell['regions']['label'] = dict(kind='text', box=[12, 2, 100, dict(input='height', offset=-4)])
                nodes.append(dict(kind='text', region='label', fontSize=12, content=['label'], fill='label'))
                # Exercise multiline default replay and a rotated numeric transform.
                if family == 'copper':
                    nodes[-1].update(tilt=-45, content=['label', 'label', 'label'])
            else:
                nodes.append(dict(kind='path', d=[['M', 12, 10], ['L', 100, 120]], stroke='ink',
                                  strokeWidth=2, linecap='round', dash=[2, 4], opacity=.8))
            entries.append([key+'/'+family+'.json', cell])
    return dict(subjects=subjects, entries=entries)
