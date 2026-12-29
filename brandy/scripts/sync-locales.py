"""Keeps the translated catalogs in step with en.json. New or reworded texts fall back to English."""
import glob, json, re, sys
D = sys.argv[1] if len(sys.argv) > 1 else 'ui/desktop/src/i18n/messages'
en = json.load(open(f'{D}/en.json', encoding='utf8'))
REWORDED = re.compile(r'^(modeSelectionItem\.|onboardingGuard\.welcomeDescription|onboardingSuccess\.allSet|skillsView\.(addSkill|skillsDescription|noSkillsDescription)|scheduleModal\.(yaml|deepLink|savedRecipes|sourceLabel)$|extensionsView\.description)')
for f in sorted(glob.glob(f'{D}/*.json')):
    if f.endswith('/en.json'):
        continue
    old = json.load(open(f, encoding='utf8'))
    new = {k: (v if k not in old or REWORDED.match(k) else old[k]) for k, v in en.items()}
    json.dump(new, open(f, 'w', encoding='utf8'), ensure_ascii=False, indent=2)
    open(f, 'a').write('\n')
