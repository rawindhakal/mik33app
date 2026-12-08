import 'package:flutter/material.dart';
import '../core/app_state.dart';
import '../core/theme.dart';
import '../widgets/mig_widgets.dart';

class StoreScreen extends StatefulWidget {
  final AppState app;
  const StoreScreen({super.key, required this.app});

  @override
  State<StoreScreen> createState() => _StoreScreenState();
}

class _StoreScreenState extends State<StoreScreen> with SingleTickerProviderStateMixin {
  late TabController _tabs;
  bool _loading = true;
  List<Map<String, dynamic>> _frames = [];
  List<Map<String, dynamic>> _avatarItems = [];
  List<Map<String, dynamic>> _emotePacks = [];
  Set<String> _ownedFrames = {};
  Set<String> _ownedItems = {};
  Set<String> _ownedEmotes = {};
  String _activeFrame = '';
  List<Map<String, dynamic>> _missions = [];
  List<Map<String, dynamic>> _milestones = [];
  Map<String, dynamic> _streak = const {};
  Map<String, dynamic> _spin = const {};
  int _dailyMax = 1000000;
  int _dailyClaimed = 0;
  String _today = '';
  bool _spinning = false;

  // Chibi Avatar Maker live draft
  late Map<String, dynamic> _draft;
  bool _savingAvatar = false;

  @override
  void initState() {
    super.initState();
    _tabs = TabController(length: 4, vsync: this, initialIndex: widget.app.storeInitialTab.clamp(0, 3));
    final cur = widget.app.me?.avatar ?? {};
    _draft = cur['type'] == 'chibi'
        ? Map<String, dynamic>.from(cur)
        : {
            'type': 'chibi',
            'gender': 'male',
            'skin': 'peach',
            'hair': 'short_dark',
            'outfit': 'hoodie_cyan',
            'acc': '',
            'scene': 'sky',
          };
    _loadAll();
  }

  @override
  void dispose() {
    _tabs.dispose();
    super.dispose();
  }

  Future<void> _loadAll() async {
    setState(() => _loading = true);
    try {
      final results = await Future.wait([
        widget.app.api.get('/store/catalog'),
        widget.app.api.get('/store/rewards'),
      ]);
      final cat = results[0];
      final rew = results[1];
      _frames = ((cat['frames'] as List?) ?? []).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
      _avatarItems = ((cat['avatarItems'] as List?) ?? []).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
      _emotePacks = ((cat['emotePacks'] as List?) ?? []).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
      final owned = cat['owned'] is Map ? Map<String, dynamic>.from(cat['owned'] as Map) : const <String, dynamic>{};
      _ownedFrames = ((owned['frames'] as List?) ?? []).map((e) => e.toString()).toSet();
      _ownedItems = ((owned['avatarItems'] as List?) ?? []).map((e) => e.toString()).toSet();
      _ownedEmotes = ((owned['emotePacks'] as List?) ?? []).map((e) => e.toString()).toSet();
      _activeFrame = (cat['activeFrame'] ?? '').toString();
      _applyRewardsData(rew);
      widget.app.rewardsSummary = rew;
    } catch (e) {
      widget.app.showToast(e.toString(), isError: true);
    }
    if (mounted) setState(() => _loading = false);
  }

  void _applyRewardsData(Map<String, dynamic> rew) {
    _missions = ((rew['missions'] as List?) ?? []).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
    _milestones = ((rew['milestones'] as List?) ?? []).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
    _streak = rew['streak'] is Map ? Map<String, dynamic>.from(rew['streak'] as Map) : const {};
    _spin = rew['spin'] is Map ? Map<String, dynamic>.from(rew['spin'] as Map) : const {};
    _dailyMax = (rew['dailyMax'] is num) ? (rew['dailyMax'] as num).toInt() : 1000000;
    _dailyClaimed = (rew['dailyClaimed'] is num) ? (rew['dailyClaimed'] as num).toInt() : 0;
    _today = (rew['today'] ?? '').toString();
  }

  Future<void> _spinWheel() async {
    if (_spinning || _spin['claimed'] == true) return;
    setState(() => _spinning = true);
    try {
      final res = await widget.app.api.post('/store/rewards/spin', {});
      await Future.delayed(const Duration(milliseconds: 650));
      _applyRewardsData(res);
      widget.app.rewardsSummary = res;
      await widget.app.refreshMe();
    } catch (e) {
      widget.app.showToast(e.toString(), isError: true);
    }
    if (mounted) setState(() => _spinning = false);
  }

  Future<void> _saveAvatar() async {
    setState(() => _savingAvatar = true);
    try {
      await widget.app.api.patch('/users/me', {'avatar': _draft});
      await widget.app.refreshMe();
      widget.app.showToast('Avatar updated!');
    } catch (e) {
      widget.app.showToast(e.toString(), isError: true);
    }
    if (mounted) setState(() => _savingAvatar = false);
  }

  Future<void> _buy(String itemType, String itemCode) async {
    try {
      await widget.app.api.post('/store/buy', {'itemType': itemType, 'itemCode': itemCode});
      widget.app.showToast('Purchased!');
      await widget.app.refreshMe();
      await _loadAll();
    } catch (e) {
      widget.app.showToast(e.toString(), isError: true);
    }
  }

  Future<void> _equipFrame(String code) async {
    try {
      await widget.app.api.post('/store/equip-frame', {'frame': code});
      widget.app.showToast(code.isEmpty ? 'Frame removed' : 'Frame equipped');
      await widget.app.refreshMe();
      await _loadAll();
    } catch (e) {
      widget.app.showToast(e.toString(), isError: true);
    }
  }

  Future<void> _claimMission(String code) async {
    try {
      final res = await widget.app.api.post('/store/rewards/claim', {'code': code});
      _applyRewardsData(res);
      widget.app.rewardsSummary = res;
      await widget.app.refreshMe();
      if (mounted) setState(() {});
    } catch (e) {
      widget.app.showToast(e.toString(), isError: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    final bal = widget.app.me?.mikCredit ?? 0;
    return Container(
      color: pal.bg,
      child: Column(
        children: [
          Container(
            color: pal.card,
            child: Column(
              children: [
                Padding(
                  padding: const EdgeInsets.fromLTRB(14, 10, 14, 6),
                  child: Row(
                    children: [
                      Text('mig33 Store', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w900, color: pal.ink)),
                      const Spacer(),
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                        decoration: BoxDecoration(
                          color: pal.raised,
                          borderRadius: BorderRadius.circular(12),
                          border: Border.all(color: pal.border),
                        ),
                        child: Text('$bal migCredit', style: TextStyle(fontWeight: FontWeight.w800, color: pal.ink, fontSize: 12.5)),
                      ),
                    ],
                  ),
                ),
                TabBar(
                  controller: _tabs,
                  isScrollable: true,
                  labelColor: pal.isDark ? const Color(0xFF38BDF8) : MigColors.brandDark,
                  unselectedLabelColor: pal.muted,
                  indicatorColor: MigColors.orange,
                  tabs: const [
                    Tab(text: 'Avatar Maker'),
                    Tab(text: 'Frames (17)'),
                    Tab(text: 'Packs & Props'),
                    Tab(text: 'Daily Rewards'),
                  ],
                ),
              ],
            ),
          ),
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : TabBarView(
                    controller: _tabs,
                    children: [
                      _buildAvatarMaker(),
                      _buildFrames(),
                      _buildPacksAndProps(),
                      _buildDailyRewards(),
                    ],
                  ),
          ),
        ],
      ),
    );
  }

  Widget _buildAvatarMaker() {
    return ListView(
      padding: const EdgeInsets.all(14),
      children: [
        Center(
          child: Column(
            children: [
              MigAvatar(
                avatar: _draft,
                name: widget.app.me?.username ?? 'M3',
                size: 112,
                activeFrame: _activeFrame,
              ),
              const SizedBox(height: 10),
              MigGlossyButton(
                label: 'Save Avatar',
                icon: Icons.check_rounded,
                loading: _savingAvatar,
                onPressed: _saveAvatar,
              ),
            ],
          ),
        ),
        const SizedBox(height: 16),
        _pickerSection('1. Gender', 'gender', const [
          ('male', 'Male'),
          ('female', 'Female'),
        ]),
        _pickerSection('2. Skin Tone', 'skin', const [
          ('fair', 'Fair'),
          ('peach', 'Peach'),
          ('tan', 'Tan'),
          ('olive', 'Olive'),
          ('brown', 'Brown'),
          ('deep', 'Deep'),
        ]),
        _pickerSection('3. Hair Style', 'hair', const [
          ('short_dark', 'Short Dark'),
          ('spiky_orange', 'Spiky Orange'),
          ('long_brown', 'Long Brown'),
          ('bob_pink', 'Pink Bob'),
          ('curly_black', 'Curly'),
          ('blonde', 'Blonde'),
          ('blue_anime', 'Sky Blue'),
          ('crown', 'Crown'),
          ('headphones', 'Headphones'),
        ]),
        _pickerSection('4. Outfit', 'outfit', const [
          ('hoodie_cyan', 'mig33 Hoodie'),
          ('tee_orange', 'Orange Tee'),
          ('jacket_navy', 'Navy Jacket'),
          ('dress_pink', 'Pink Dress'),
          ('suit_black', 'Suit'),
          ('trench', 'Trench'),
          ('superhero', 'Hero Cape'),
        ]),
        _pickerSection('5. Accessory', 'acc', const [
          ('', 'None'),
          ('sunglasses', 'Shades'),
          ('crown', 'Mini Crown'),
        ]),
        _pickerSection('6. Scene', 'scene', const [
          ('sky', 'mig33 Sky'),
          ('sunset', 'Sunset'),
          ('sakura', 'Sakura'),
          ('night', 'Night'),
          ('mint', 'Mint'),
        ]),
      ],
    );
  }

  Widget _pickerSection(String title, String key, List<(String, String)> opts) {
    final pal = MigPalette.of(context);
    final cur = (_draft[key] ?? '').toString();
    return Card(
      margin: const EdgeInsets.only(bottom: 10),
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(title, style: TextStyle(fontWeight: FontWeight.w800, fontSize: 13.5, color: pal.ink)),
            const SizedBox(height: 8),
            Wrap(
              spacing: 6,
              runSpacing: 6,
              children: opts.map((o) {
                final sel = cur == o.$1;
                return ChoiceChip(
                  selected: sel,
                  showCheckmark: false,
                  selectedColor: MigColors.brand,
                  backgroundColor: pal.raised,
                  label: Text(
                    o.$2,
                    style: TextStyle(color: sel ? Colors.white : pal.ink, fontSize: 12, fontWeight: FontWeight.w700),
                  ),
                  onSelected: (_) => setState(() => _draft = {..._draft, key: o.$1}),
                );
              }).toList(),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildFrames() {
    return GridView.builder(
      padding: const EdgeInsets.all(12),
      itemCount: _frames.length,
      gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
        crossAxisCount: 2,
        childAspectRatio: 0.92,
        crossAxisSpacing: 10,
        mainAxisSpacing: 10,
      ),
      itemBuilder: (_, i) {
        final f = _frames[i];
        final code = (f['code'] ?? '').toString();
        final owned = _ownedFrames.contains(code);
        final equipped = _activeFrame == code;
        return Card(
          child: Padding(
            padding: const EdgeInsets.all(10),
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                MigAvatar(
                  avatar: widget.app.me?.avatar ?? const {},
                  name: widget.app.me?.username ?? 'M3',
                  size: 54,
                  activeFrame: code,
                ),
                const SizedBox(height: 8),
                Text(
                  '${f['icon'] ?? ''} ${f['name']}',
                  textAlign: TextAlign.center,
                  style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 13),
                ),
                const SizedBox(height: 4),
                if (equipped)
                  OutlinedButton(
                    onPressed: () => _equipFrame(''),
                    child: const Text('Unequip'),
                  )
                else if (owned)
                  MigGlossyButton(
                    label: 'Equip',
                    cyan: true,
                    padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 7),
                    onPressed: () => _equipFrame(code),
                  )
                else
                  MigGlossyButton(
                    label: 'Buy · ${f['price']}',
                    padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 7),
                    onPressed: () => _buy('frame', code),
                  ),
              ],
            ),
          ),
        );
      },
    );
  }

  Widget _buildPacksAndProps() {
    final pal = MigPalette.of(context);
    return ListView(
      padding: const EdgeInsets.all(12),
      children: [
        Text('Emoticon Packs', style: TextStyle(fontWeight: FontWeight.w900, fontSize: 15, color: pal.brandText)),
        const SizedBox(height: 8),
        ..._emotePacks.map((p) {
          final code = (p['code'] ?? '').toString();
          final owned = p['free'] == true || _ownedEmotes.contains(code);
          return Card(
            margin: const EdgeInsets.only(bottom: 8),
            child: ListTile(
              leading: Text((p['icon'] ?? '😀').toString(), style: const TextStyle(fontSize: 26)),
              title: Text((p['name'] ?? '').toString(), style: const TextStyle(fontWeight: FontWeight.w800)),
              subtitle: Text('${p['count'] ?? 0} emoticons'),
              trailing: owned
                  ? const Chip(label: Text('Owned', style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w700)))
                  : MigGlossyButton(
                      label: '${p['price']} cr',
                      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
                      onPressed: () => _buy('emote_pack', code),
                    ),
            ),
          );
        }),
        const SizedBox(height: 12),
        Text('Avatar Props & Wardrobe', style: TextStyle(fontWeight: FontWeight.w900, fontSize: 15, color: pal.brandText)),
        const SizedBox(height: 8),
        ..._avatarItems.map((it) {
          final code = (it['code'] ?? '').toString();
          final owned = _ownedItems.contains(code);
          return Card(
            margin: const EdgeInsets.only(bottom: 8),
            child: ListTile(
              leading: Text((it['icon'] ?? '✨').toString(), style: const TextStyle(fontSize: 26)),
              title: Text((it['name'] ?? '').toString(), style: const TextStyle(fontWeight: FontWeight.w800)),
              subtitle: Text((it['category'] ?? '').toString()),
              trailing: owned
                  ? const Chip(label: Text('Owned', style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w700)))
                  : MigGlossyButton(
                      label: '${it['price']} cr',
                      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
                      onPressed: () => _buy('avatar_item', code),
                    ),
            ),
          );
        }),
      ],
    );
  }

  String _fmtK(num n) {
    if (n >= 1000000) return '${(n / 1000000).toStringAsFixed(1).replaceAll('.0', '')}M';
    if (n >= 1000) return '${(n / 1000).round()}k';
    return n.toInt().toString();
  }

  Widget _buildDailyRewards() {
    final pal = MigPalette.of(context);
    final dailyPct = (_dailyClaimed / (_dailyMax == 0 ? 1 : _dailyMax)).clamp(0.0, 1.0);
    final streakDays = (_streak['days'] is num) ? (_streak['days'] as num).toInt() : 1;
    final streakDay = (_streak['dayInCycle'] is num) ? (_streak['dayInCycle'] as num).toInt() : 1;
    final streakReward = (_streak['reward'] is num) ? (_streak['reward'] as num).toInt() : 25000;
    final streakClaimed = _streak['claimed'] == true;
    final ladder = (_streak['ladder'] as List?)?.whereType<num>().map((e) => e.toInt()).toList() ??
        const [25000, 50000, 100000, 150000, 200000, 300000, 500000];
    final spinClaimed = _spin['claimed'] == true;
    final spinLastWin = (_spin['lastWin'] is num) ? (_spin['lastWin'] as num).toInt() : 0;
    final spinPrizes = (_spin['prizes'] as List?)?.whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList() ?? const [];

    final readyBundle = _missions.where((m) => m['ready'] == true || m['done'] == true).length +
        (streakClaimed ? 0 : 1) +
        _milestones.where((m) => m['ready'] == true || m['done'] == true).length;

    Widget missionCard(Map<String, dynamic> m, {String lockedText = 'In progress'}) {
      final ready = m['ready'] == true || m['done'] == true;
      final claimed = m['claimed'] == true;
      final prog = (m['progress'] is num) ? (m['progress'] as num).toInt() : 0;
      final target = (m['target'] is num) ? (m['target'] as num).toInt() : 1;
      final reward = (m['reward'] is num) ? (m['reward'] as num).toInt() : 0;
      final pct = (prog / (target == 0 ? 1 : target)).clamp(0.0, 1.0);
      return Card(
        margin: const EdgeInsets.only(bottom: 8),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(14),
          side: BorderSide(color: ready ? const Color(0xA6F59E0B) : pal.border),
        ),
        child: Padding(
          padding: const EdgeInsets.all(11),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Text((m['icon'] ?? '🎁').toString(), style: const TextStyle(fontSize: 24)),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Flexible(
                              child: Text((m['title'] ?? '').toString(),
                                  style: TextStyle(color: pal.ink, fontWeight: FontWeight.w800, fontSize: 13.5),
                                  overflow: TextOverflow.ellipsis),
                            ),
                            const SizedBox(width: 6),
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 1),
                              decoration: BoxDecoration(
                                color: const Color(0x24F37714),
                                borderRadius: BorderRadius.circular(999),
                              ),
                              child: Text('+${_fmtK(reward)} 💳',
                                  style: const TextStyle(color: MigColors.orange, fontSize: 10.5, fontWeight: FontWeight.w900)),
                            ),
                          ],
                        ),
                        Text((m['desc'] ?? '').toString(), style: TextStyle(fontSize: 11.5, color: pal.muted)),
                      ],
                    ),
                  ),
                  const SizedBox(width: 6),
                  if (claimed)
                    Chip(
                      visualDensity: VisualDensity.compact,
                      label: Text('✓ Done', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: pal.muted)),
                    )
                  else if (ready)
                    MigGlossyButton(
                      label: 'Claim',
                      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
                      onPressed: () => _claimMission((m['code'] ?? '').toString()),
                    )
                  else
                    Text('$prog/$target', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 12, color: pal.brandText)),
                ],
              ),
              const SizedBox(height: 7),
              ClipRRect(
                borderRadius: BorderRadius.circular(6),
                child: LinearProgressIndicator(
                  value: pct,
                  minHeight: 6,
                  backgroundColor: pal.raised,
                  valueColor: AlwaysStoppedAnimation(claimed ? MigColors.online : MigColors.orange),
                ),
              ),
            ],
          ),
        ),
      );
    }

    return RefreshIndicator(
      onRefresh: _loadAll,
      child: ListView(
        padding: const EdgeInsets.all(14),
        children: [
          // 1,000,000 Daily Activity Meter Hero
          Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              gradient: const LinearGradient(
                begin: Alignment.topLeft,
                end: Alignment.bottomRight,
                colors: [Color(0xFFF37714), Color(0xFFF45B69), Color(0xFF7C3AED)],
              ),
              borderRadius: BorderRadius.circular(16),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('☀️ DAILY ACTIVITY REWARDS · $_today',
                    style: const TextStyle(color: Colors.white70, fontSize: 10.5, fontWeight: FontWeight.w900)),
                const SizedBox(height: 3),
                const Text('Earn up to 1,000,000 Coins Daily!',
                    style: TextStyle(color: Colors.white, fontSize: 17, fontWeight: FontWeight.w900)),
                const SizedBox(height: 2),
                Text('Claimed today: $_dailyClaimed / $_dailyMax 💳 · 🔥 $streakDays-day streak',
                    style: const TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.w700)),
                const SizedBox(height: 9),
                ClipRRect(
                  borderRadius: BorderRadius.circular(999),
                  child: LinearProgressIndicator(
                    value: dailyPct,
                    minHeight: 7,
                    backgroundColor: Colors.white24,
                    valueColor: const AlwaysStoppedAnimation(Color(0xFFFDE047)),
                  ),
                ),
                if (readyBundle > 0) ...[
                  const SizedBox(height: 10),
                  SizedBox(
                    width: double.infinity,
                    child: ElevatedButton(
                      style: ElevatedButton.styleFrom(
                        backgroundColor: Colors.white,
                        foregroundColor: const Color(0xFFDC2626),
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(999)),
                      ),
                      onPressed: () => _claimMission('claim_all'),
                      child: Text('✨ Claim All Ready ($readyBundle)', style: const TextStyle(fontWeight: FontWeight.w900)),
                    ),
                  ),
                ],
              ],
            ),
          ),

          const SizedBox(height: 12),

          // Free Daily Lucky Spin
          Card(
            margin: const EdgeInsets.only(bottom: 10),
            child: Padding(
              padding: const EdgeInsets.all(12),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Text('🎡 Free Daily Lucky Spin', style: TextStyle(color: pal.ink, fontWeight: FontWeight.w900, fontSize: 14)),
                      const Spacer(),
                      Text(spinClaimed ? 'Used today' : '1 Free Spin',
                          style: const TextStyle(color: MigColors.orange, fontSize: 11, fontWeight: FontWeight.w800)),
                    ],
                  ),
                  const SizedBox(height: 4),
                  Text('Win 25,000 to 500,000 bonus coins every day!', style: TextStyle(color: pal.muted, fontSize: 12)),
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 5,
                    runSpacing: 5,
                    children: spinPrizes.map((p) {
                      final hit = spinClaimed && p['amount'] == spinLastWin;
                      return Container(
                        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                        decoration: BoxDecoration(
                          color: hit ? const Color(0xFFF59E0B) : pal.raised,
                          borderRadius: BorderRadius.circular(999),
                          border: Border.all(color: hit ? const Color(0xFFF59E0B) : pal.border),
                        ),
                        child: Text(
                          (p['label'] ?? '').toString(),
                          style: TextStyle(
                            color: hit ? Colors.black : pal.ink,
                            fontSize: 11,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                      );
                    }).toList(),
                  ),
                  const SizedBox(height: 10),
                  SizedBox(
                    width: double.infinity,
                    child: MigGlossyButton(
                      label: spinClaimed
                          ? '✓ Won $spinLastWin coins today'
                          : (_spinning ? '🎰 Spinning…' : '🎰 Spin Now (FREE!)'),
                      onPressed: (spinClaimed || _spinning) ? null : _spinWheel,
                    ),
                  ),
                ],
              ),
            ),
          ),

          // 7-Day Login Streak Ladder
          Card(
            margin: const EdgeInsets.only(bottom: 12),
            child: Padding(
              padding: const EdgeInsets.all(12),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Text('🔥 7-Day Login Streak', style: TextStyle(color: pal.ink, fontWeight: FontWeight.w900, fontSize: 14)),
                      const Spacer(),
                      Text('Day $streakDay / 7', style: const TextStyle(color: MigColors.orange, fontSize: 11, fontWeight: FontWeight.w800)),
                    ],
                  ),
                  const SizedBox(height: 8),
                  Row(
                    children: List.generate(ladder.length, (i) {
                      final d = i + 1;
                      final isDone = d < streakDay;
                      final isToday = d == streakDay;
                      return Expanded(
                        child: Container(
                          margin: const EdgeInsets.symmetric(horizontal: 2),
                          padding: const EdgeInsets.symmetric(vertical: 5),
                          decoration: BoxDecoration(
                            color: isToday
                                ? const Color(0x38F59E0B)
                                : isDone
                                    ? const Color(0x2422C55E)
                                    : pal.raised,
                            borderRadius: BorderRadius.circular(8),
                            border: Border.all(
                              color: isToday ? const Color(0xFFF59E0B) : (isDone ? const Color(0x7022C55E) : pal.border),
                            ),
                          ),
                          child: Column(
                            children: [
                              Text('D$d', style: TextStyle(color: pal.muted, fontSize: 9.5, fontWeight: FontWeight.w700)),
                              Text(_fmtK(ladder[i]), style: TextStyle(color: pal.ink, fontSize: 9.5, fontWeight: FontWeight.w900)),
                            ],
                          ),
                        ),
                      );
                    }),
                  ),
                  const SizedBox(height: 10),
                  SizedBox(
                    width: double.infinity,
                    child: MigGlossyButton(
                      label: streakClaimed ? '✓ Streak Claimed Today' : '🔥 Claim Day $streakDay (+${_fmtK(streakReward)} 💳)',
                      onPressed: streakClaimed ? null : () => _claimMission('streak_bonus'),
                    ),
                  ),
                ],
              ),
            ),
          ),

          Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: Text("⚡ Today's Activity Missions (1,000,000 Coins)",
                style: TextStyle(color: pal.ink, fontSize: 13.5, fontWeight: FontWeight.w900)),
          ),
          ..._missions.map((m) => missionCard(m)),

          const SizedBox(height: 8),
          Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: Text('🏅 Bonus Milestone Rewards (Up to 1,200,000 Coins)',
                style: TextStyle(color: pal.ink, fontSize: 13.5, fontWeight: FontWeight.w900)),
          ),
          ..._milestones.map((m) => missionCard(m, lockedText: 'Locked')),
        ],
      ),
    );
  }
}
