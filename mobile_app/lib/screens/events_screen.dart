// Events: browse, get one QR ticket, show it at the door; organizers publish, scan and track.
import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:mobile_scanner/mobile_scanner.dart';
import '../core/api_service.dart';
import '../core/app_state.dart';
import '../core/theme.dart';
import '../widgets/chat_strip.dart';
import '../widgets/photo_tools.dart';
import 'me_screen.dart';

const _categories = <String, String>{
  'music': '🎵 Music', 'sports': '⚽ Sports', 'tech': '💻 Tech', 'education': '🎓 Education', 'business': '💼 Business',
  'gaming': '🎮 Gaming', 'food': '🍜 Food', 'culture': '🪔 Culture', 'meetup': '🤝 Meetup', 'other': '✨ Other',
};
const _months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const _days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

String _when(Object? iso) {
  final d = DateTime.tryParse('${iso ?? ''}')?.toLocal();
  if (d == null) return '';
  final h = d.hour % 12 == 0 ? 12 : d.hour % 12;
  return '${_days[d.weekday - 1]} ${d.day} ${_months[d.month - 1]}, $h:${d.minute.toString().padLeft(2, '0')} ${d.hour < 12 ? 'AM' : 'PM'}';
}

int _n(Object? v) => (v as num?)?.toInt() ?? 0;
String _money(Object? v) => _n(v) == 0 ? 'Free' : '${_n(v)} 💳';
String _place(Map e) => [e['venue'], e['city']].where((x) => '${x ?? ''}'.isNotEmpty).join(', ');
List<Map<String, dynamic>> _maps(Object? v) => ((v as List?) ?? []).whereType<Map>().map((m) => Map<String, dynamic>.from(m)).toList();

Future<void> _push(BuildContext context, Widget screen) => Navigator.of(context).push(MaterialPageRoute(builder: (_) => screen));

/// Runs a request and shows why if it fails. True when it worked.
Future<bool> _try(AppState app, Future<void> Function() job) async {
  try {
    await job();
    return true;
  } catch (e) {
    app.showToast(e is ApiException ? e.message : 'Something went wrong', isError: true);
    return false;
  }
}

Future<bool> _confirm(BuildContext context, String title, String body, String yes) async =>
    await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        title: Text(title),
        content: Text(body),
        actions: [
          TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Back')),
          FilledButton(onPressed: () => Navigator.pop(c, true), child: Text(yes)),
        ],
      ),
    ) ??
    false;

Widget _card(BuildContext context, Widget child, {VoidCallback? onTap}) {
  final pal = MigPalette.of(context);
  return Padding(
    padding: const EdgeInsets.only(bottom: 10),
    child: Material(
      color: pal.card,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18), side: BorderSide(color: pal.border)),
      child: InkWell(borderRadius: BorderRadius.circular(18), onTap: onTap, child: Padding(padding: const EdgeInsets.all(14), child: child)),
    ),
  );
}

Widget _page(BuildContext context, AppState app, String title, Widget body) => Scaffold(
      backgroundColor: MigPalette.of(context).bg,
      appBar: AppBar(title: Text(title, maxLines: 1, overflow: TextOverflow.ellipsis), actions: shellActions(context, app)),
      body: withChatStrip(app, body),
    );

Widget _cover(AppState app, Map e, {double? width, double height = 180}) {
  final url = '${e['coverUrl'] ?? ''}';
  final placeholder = Container(
    width: width,
    height: height,
    alignment: Alignment.center,
    color: const Color(0x228B5CF6),
    child: Text((_categories[e['category']] ?? _categories['other']!).split(' ').first, style: const TextStyle(fontSize: 30)),
  );
  return ClipRRect(
    borderRadius: BorderRadius.circular(14),
    child: url.isEmpty ? placeholder : Image.network('${app.api.baseUrl}$url', width: width ?? double.infinity, height: height, fit: BoxFit.cover, errorBuilder: (_, _, _) => placeholder),
  );
}

// ── Browse ───────────────────────────────────────────────────────────────────
class EventsScreen extends StatefulWidget {
  final AppState app;
  const EventsScreen({super.key, required this.app});
  @override
  State<EventsScreen> createState() => _EventsScreenState();
}

class _EventsScreenState extends State<EventsScreen> {
  String _scope = 'upcoming';
  String _category = '';
  final _search = TextEditingController();
  List<Map<String, dynamic>>? _events;
  String _error = '';
  int _request = 0;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    final mine = ++_request;
    try {
      final q = Uri(queryParameters: {'scope': _scope, 'category': _category, 'q': _search.text.trim()}).query;
      final res = await widget.app.api.get('/events?$q');
      // A slower, older answer must not replace a newer one.
      if (mounted && mine == _request) setState(() { _events = _maps(res['events']); _error = ''; });
    } catch (e) {
      if (mounted && mine == _request) setState(() => _error = e is ApiException ? e.message : 'Could not load events');
    }
  }

  Future<void> _open(Widget screen) async {
    await _push(context, screen);
    if (mounted) _load();
  }

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    final events = _events;
    return _page(
      context,
      widget.app,
      'Events',
      RefreshIndicator(
        onRefresh: _load,
        child: ListView(padding: const EdgeInsets.all(12), children: [
          Row(children: [
            Expanded(child: FilledButton.icon(onPressed: () => _open(EventFormScreen(app: widget.app)), icon: const Icon(Icons.add_rounded), label: const Text('Create event'))),
            const SizedBox(width: 8),
            Expanded(child: OutlinedButton.icon(onPressed: () => _open(MyTicketsScreen(app: widget.app)), icon: const Icon(Icons.confirmation_number_outlined), label: const Text('My tickets'))),
          ]),
          const SizedBox(height: 10),
          SegmentedButton<String>(
            showSelectedIcon: false,
            segments: const [ButtonSegment(value: 'upcoming', label: Text('Upcoming')), ButtonSegment(value: 'past', label: Text('Past')), ButtonSegment(value: 'organizing', label: Text('Organizing'))],
            selected: {_scope},
            onSelectionChanged: (s) { setState(() { _scope = s.first; _events = null; }); _load(); },
          ),
          const SizedBox(height: 10),
          TextField(controller: _search, onChanged: (_) => _load(), decoration: const InputDecoration(prefixIcon: Icon(Icons.search_rounded), hintText: 'Search events, places…')),
          SizedBox(
            height: 52,
            child: ListView(scrollDirection: Axis.horizontal, children: [
              for (final c in <MapEntry<String, String>>[const MapEntry('', 'All'), ..._categories.entries])
                Padding(
                  padding: const EdgeInsets.only(right: 6),
                  child: ChoiceChip(label: Text(c.value), selected: _category == c.key, onSelected: (_) { setState(() { _category = c.key; _events = null; }); _load(); }),
                ),
            ]),
          ),
          if (_error.isNotEmpty) _card(context, Text(_error, style: TextStyle(color: pal.muted))),
          if (events == null && _error.isEmpty) const Padding(padding: EdgeInsets.all(30), child: Center(child: CircularProgressIndicator())),
          if (events != null && events.isEmpty)
            _card(context, Text(_scope == 'organizing' ? 'You are not organizing anything yet.' : 'No events found. Why not create one?', style: TextStyle(color: pal.muted))),
          for (final e in events ?? const <Map<String, dynamic>>[])
            _card(
              context,
              Row(children: [
                _cover(widget.app, e, width: 80, height: 80),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(_when(e['startsAt']), style: const TextStyle(color: MigColors.brand, fontWeight: FontWeight.w800, fontSize: 12)),
                    Text('${e['title']}', maxLines: 2, overflow: TextOverflow.ellipsis, style: TextStyle(color: pal.ink, fontWeight: FontWeight.w800, fontSize: 15)),
                    Text('📍 ${_place(e)}', maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: pal.muted, fontSize: 12.5)),
                    const SizedBox(height: 4),
                    Text(
                      '${_money(e['price'])} · ${e['status'] == 'cancelled' ? 'Cancelled' : e['myTicket'] != null ? '✓ Going' : e['isOrganizer'] == true ? 'Your event' : _n(e['seatsLeft']) == 0 ? 'Sold out' : '${_n(e['seatsLeft'])} seats left'}',
                      style: TextStyle(color: pal.ink, fontSize: 12, fontWeight: FontWeight.w700),
                    ),
                  ]),
                ),
              ]),
              onTap: () => _open(EventScreen(app: widget.app, eventId: _n(e['id']))),
            ),
        ]),
      ),
    );
  }
}

// ── One event ────────────────────────────────────────────────────────────────
class EventScreen extends StatefulWidget {
  final AppState app;
  final int eventId;
  const EventScreen({super.key, required this.app, required this.eventId});
  @override
  State<EventScreen> createState() => _EventScreenState();
}

class _EventScreenState extends State<EventScreen> {
  Map<String, dynamic>? _e;
  List<Map<String, dynamic>> _updates = [];
  String _error = '';
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final res = await widget.app.api.get('/events/${widget.eventId}');
      if (mounted) setState(() { _e = Map<String, dynamic>.from(res['event'] as Map); _updates = _maps(res['updates']); });
    } catch (e) {
      if (mounted) setState(() => _error = e is ApiException ? e.message : 'Could not load the event');
    }
  }

  Future<void> _open(Widget screen) async {
    await _push(context, screen);
    if (mounted) _load();
  }

  Future<void> _buy(Map e) async {
    final price = _n(e['price']);
    if (!await _confirm(context, price > 0 ? 'Buy ticket' : 'Get ticket', '${e['title']}\n${_when(e['startsAt'])}\n${_money(price)}', price > 0 ? 'Pay ${_money(price)}' : 'Get ticket')) return;
    setState(() => _busy = true);
    final ok = await _try(widget.app, () async => await widget.app.api.post('/events/${widget.eventId}/tickets'));
    if (!mounted) return;
    setState(() => _busy = false);
    if (ok) {
      widget.app.showToast('You are in! Your ticket is on its way by email.');
      await _open(MyTicketsScreen(app: widget.app, focusEvent: widget.eventId));
    }
  }

  void _chat(Map e) {
    final roomId = _n(e['roomId']);
    Navigator.of(context).popUntil((r) => r.isFirst);
    widget.app.openRoomById(roomId);
  }

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    final e = _e;
    if (e == null) {
      return _page(context, widget.app, 'Event', Center(child: _error.isEmpty ? const CircularProgressIndicator() : Text(_error, style: TextStyle(color: pal.muted))));
    }
    final live = e['status'] == 'published' && e['ended'] != true;
    final mine = e['myTicket'] as Map?;
    final rating = e['rating'] as Map?;
    Widget line(String text) => Padding(padding: const EdgeInsets.only(top: 6), child: Text(text, style: TextStyle(color: pal.ink, fontSize: 13.5)));
    return _page(
      context,
      widget.app,
      '${e['title']}',
      RefreshIndicator(
        onRefresh: _load,
        child: ListView(padding: const EdgeInsets.all(12), children: [
          if ('${e['coverUrl']}'.isNotEmpty) Padding(padding: const EdgeInsets.only(bottom: 10), child: _cover(widget.app, e)),
          _card(context, Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            if (e['status'] == 'cancelled') const Text('This event was cancelled', style: TextStyle(color: MigColors.brand, fontWeight: FontWeight.w800))
            else if (e['ended'] == true) Text('This event has finished', style: TextStyle(color: pal.muted, fontWeight: FontWeight.w800)),
            Text('${e['title']}', style: TextStyle(color: pal.ink, fontWeight: FontWeight.w900, fontSize: 18, fontFamily: 'SpaceGrotesk')),
            line('🗓️ ${_when(e['startsAt'])} – ${_when(e['endsAt'])}'),
            line('📍 ${_place(e)}'),
            line('👤 Organized by ${(e['organizer'] as Map)['username']}'),
            line('🎟️ ${_money(e['price'])} · ${_n(e['sold'])}/${_n(e['capacity'])} taken${rating == null ? '' : ' · ★ ${rating['average']} (${rating['count']})'}'),
          ])),
          if (mine != null)
            FilledButton.icon(onPressed: () => _open(MyTicketsScreen(app: widget.app, focusEvent: widget.eventId)), icon: const Icon(Icons.qr_code_2_rounded), label: const Text('Show my ticket'))
          else if (live && e['isOrganizer'] != true) ...[
            FilledButton(
              onPressed: _busy || _n(e['seatsLeft']) == 0 ? null : () => _buy(e),
              child: Text(_n(e['seatsLeft']) == 0 ? 'Sold out' : _n(e['price']) > 0 ? 'Buy ticket · ${_money(e['price'])}' : 'Get free ticket'),
            ),
            Padding(
              padding: const EdgeInsets.only(top: 6),
              child: Text('One ticket per person. The organizer will see your name, username and email.', textAlign: TextAlign.center, style: TextStyle(color: pal.muted, fontSize: 12)),
            ),
          ],
          const SizedBox(height: 8),
          OutlinedButton.icon(onPressed: () => _chat(e), icon: const Icon(Icons.forum_outlined), label: const Text('Event chatroom')),
          if (e['isStaff'] == true || e['canManage'] == true)
            Row(children: [
              Expanded(child: OutlinedButton.icon(onPressed: () => _open(ScanTicketsScreen(app: widget.app, eventId: widget.eventId)), icon: const Icon(Icons.qr_code_scanner_rounded), label: const Text('Scan tickets'))),
              const SizedBox(width: 8),
              Expanded(child: OutlinedButton.icon(onPressed: () => _open(EventDashboardScreen(app: widget.app, eventId: widget.eventId)), icon: const Icon(Icons.insights_rounded), label: const Text('Dashboard'))),
            ]),
          const SizedBox(height: 10),
          if ('${e['description']}'.isNotEmpty) _card(context, SizedBox(width: double.infinity, child: Text('${e['description']}', style: TextStyle(color: pal.ink)))),
          if (_updates.isNotEmpty)
            _card(context, Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Text('Updates from the organizer', style: TextStyle(color: pal.ink, fontWeight: FontWeight.w900)),
              for (final u in _updates) ...[line('${u['message']}'), Text(_when(u['createdAt']), style: TextStyle(color: pal.muted, fontSize: 11.5))],
            ])),
          if (mine?['status'] == 'used' && e['started'] == true)
            _card(context, Column(children: [
              Text('Rate this event', style: TextStyle(color: pal.ink, fontWeight: FontWeight.w900)),
              Row(mainAxisAlignment: MainAxisAlignment.center, children: [
                for (var i = 1; i <= 5; i++)
                  IconButton(
                    tooltip: '$i stars',
                    icon: Icon(i <= _n(e['myRating']) ? Icons.star_rounded : Icons.star_border_rounded, color: const Color(0xFFF59E0B), size: 32),
                    onPressed: () async {
                      if (await _try(widget.app, () async => await widget.app.api.post('/events/${widget.eventId}/rate', {'stars': i}))) _load();
                    },
                  ),
              ]),
            ])),
        ]),
      ),
    );
  }
}

// ── My tickets ───────────────────────────────────────────────────────────────
class MyTicketsScreen extends StatefulWidget {
  final AppState app;
  final int? focusEvent;
  const MyTicketsScreen({super.key, required this.app, this.focusEvent});
  @override
  State<MyTicketsScreen> createState() => _MyTicketsScreenState();
}

class _MyTicketsScreenState extends State<MyTicketsScreen> {
  List<Map<String, dynamic>>? _tickets;
  String _error = '';

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final res = await widget.app.api.get('/events/tickets/mine');
      final list = _maps(res['tickets']);
      final i = list.indexWhere((t) => t['eventId'] == widget.focusEvent);
      if (i > 0) list.insert(0, list.removeAt(i));
      if (mounted) setState(() { _tickets = list; _error = ''; });
    } catch (e) {
      if (mounted) setState(() => _error = e is ApiException ? e.message : 'Could not load your tickets');
    }
  }

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    final tickets = _tickets;
    return _page(
      context,
      widget.app,
      'My tickets',
      tickets == null
          ? Center(child: _error.isEmpty ? const CircularProgressIndicator() : Text(_error, style: TextStyle(color: pal.muted)))
          : RefreshIndicator(
              onRefresh: _load,
              child: ListView(padding: const EdgeInsets.all(12), children: [
                if (tickets.isEmpty) _card(context, Text('No tickets yet. Find an event and get one.', style: TextStyle(color: pal.muted))),
                for (final t in tickets) _ticket(context, t),
              ]),
            ),
    );
  }

  Widget _ticket(BuildContext context, Map<String, dynamic> t) {
    final pal = MigPalette.of(context);
    final used = t['status'] == 'used';
    final qr = '${t['qr']}'.split(',').last;
    final upcoming = DateTime.tryParse('${t['startsAt']}')?.isAfter(DateTime.now()) ?? false;
    final eventId = _n(t['eventId']);
    return _card(context, Column(children: [
      Text('${t['title']}', textAlign: TextAlign.center, style: TextStyle(color: pal.ink, fontWeight: FontWeight.w900, fontSize: 16)),
      Text('${_when(t['startsAt'])} · ${_place(t)}', textAlign: TextAlign.center, style: TextStyle(color: pal.muted, fontSize: 12.5)),
      const SizedBox(height: 10),
      if (qr.isNotEmpty)
        Opacity(
          opacity: used ? .35 : 1,
          child: Container(
            padding: const EdgeInsets.all(6),
            decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(14)),
            child: Image.memory(base64Decode(qr), width: 230, height: 230, gaplessPlayback: true, filterQuality: FilterQuality.none),
          ),
        ),
      const SizedBox(height: 8),
      SelectableText('${t['code']}', style: TextStyle(color: pal.ink, fontFamily: 'JetBrainsMono', fontSize: 20, letterSpacing: 3, fontWeight: FontWeight.w700)),
      Text(used ? '✓ Checked in ${_when(t['checkedInAt'])}' : 'Show this at the entrance · admits one', style: TextStyle(color: pal.muted, fontSize: 12.5)),
      if ('${t['emailError']}'.isNotEmpty) Text('${t['emailError']}', textAlign: TextAlign.center, style: const TextStyle(color: MigColors.brand, fontSize: 12)),
      Wrap(alignment: WrapAlignment.center, children: [
        TextButton.icon(
          icon: const Icon(Icons.mail_outline_rounded),
          label: const Text('Email my ticket'),
          onPressed: () async {
            if (await _try(widget.app, () async => await widget.app.api.post('/events/$eventId/tickets/email'))) widget.app.showToast('Ticket emailed to your address');
          },
        ),
        TextButton(onPressed: () => _push(context, EventScreen(app: widget.app, eventId: eventId)), child: const Text('Event page')),
        if (!used && upcoming)
          TextButton(
            onPressed: () async {
              final paid = _n(t['pricePaid']);
              if (!await _confirm(context, 'Return ticket?', 'Your place will be given up.${paid > 0 ? ' $paid migCredit comes back to your wallet.' : ''}', 'Return ticket')) return;
              if (await _try(widget.app, () async => await widget.app.api.delete('/events/$eventId/tickets'))) _load();
            },
            child: const Text('Return ticket'),
          ),
      ]),
    ]));
  }
}

// ── Create / edit ────────────────────────────────────────────────────────────
class EventFormScreen extends StatefulWidget {
  final AppState app;
  final Map<String, dynamic>? event;
  const EventFormScreen({super.key, required this.app, this.event});
  @override
  State<EventFormScreen> createState() => _EventFormScreenState();
}

class _EventFormScreenState extends State<EventFormScreen> {
  late final Map<String, dynamic> _e = widget.event ?? {};
  late final _title = TextEditingController(text: '${_e['title'] ?? ''}');
  late final _venue = TextEditingController(text: '${_e['venue'] ?? ''}');
  late final _city = TextEditingController(text: '${_e['city'] ?? ''}');
  late final _price = TextEditingController(text: '${_e['price'] ?? 0}');
  late final _capacity = TextEditingController(text: '${_e['capacity'] ?? 50}');
  late final _about = TextEditingController(text: '${_e['description'] ?? ''}');
  late String _category = '${_e['category'] ?? 'meetup'}';
  late String _coverUrl = '${_e['coverUrl'] ?? ''}';
  late DateTime? _starts = DateTime.tryParse('${_e['startsAt'] ?? ''}')?.toLocal();
  late DateTime? _ends = DateTime.tryParse('${_e['endsAt'] ?? ''}')?.toLocal();
  bool _busy = false;

  @override
  void dispose() {
    for (final c in [_title, _venue, _city, _price, _capacity, _about]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<DateTime?> _pick(DateTime? current) async {
    final now = DateTime.now();
    final start = current ?? _starts ?? now.add(const Duration(days: 1));
    final day = await showDatePicker(context: context, initialDate: start.isBefore(now) ? now : start, firstDate: DateTime(now.year, now.month, now.day), lastDate: now.add(const Duration(days: 730)));
    if (day == null || !mounted) return null;
    final time = await showTimePicker(context: context, initialTime: TimeOfDay.fromDateTime(start));
    if (time == null) return null;
    return DateTime(day.year, day.month, day.day, time.hour, time.minute);
  }

  Future<void> _save() async {
    final body = <String, dynamic>{
      'title': _title.text,
      'category': _category,
      'venue': _venue.text,
      'city': _city.text,
      'startsAt': _starts?.toUtc().toIso8601String() ?? '',
      'endsAt': _ends?.toUtc().toIso8601String() ?? '',
      'price': int.tryParse(_price.text.trim()) ?? -1,
      'capacity': int.tryParse(_capacity.text.trim()) ?? 0,
      'description': _about.text,
      'coverUrl': _coverUrl,
    };
    setState(() => _busy = true);
    int? created;
    final ok = await _try(widget.app, () async {
      if (widget.event == null) {
        final res = await widget.app.api.post('/events', body);
        created = _n((res['event'] as Map)['id']);
      } else {
        await widget.app.api.patch('/events/${widget.event!['id']}', body);
      }
    });
    if (!mounted) return;
    setState(() => _busy = false);
    if (!ok) return;
    widget.app.showToast(widget.event == null ? 'Your event is live' : 'Saved');
    if (created != null) {
      Navigator.of(context).pushReplacement(MaterialPageRoute(builder: (_) => EventScreen(app: widget.app, eventId: created!)));
    } else {
      Navigator.of(context).pop();
    }
  }

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    Widget field(TextEditingController c, String label, {int lines = 1, int? max, bool number = false}) => Padding(
          padding: const EdgeInsets.only(bottom: 10),
          child: TextField(
            controller: c,
            maxLines: lines,
            maxLength: max,
            keyboardType: number ? TextInputType.number : null,
            inputFormatters: number ? [FilteringTextInputFormatter.digitsOnly] : null,
            decoration: InputDecoration(labelText: label, counterText: ''),
          ),
        );
    Widget date(String label, DateTime? value, void Function(DateTime) set) => Padding(
          padding: const EdgeInsets.only(bottom: 10),
          child: OutlinedButton.icon(
            icon: const Icon(Icons.schedule_rounded),
            label: Text(value == null ? '$label: choose date and time' : '$label: ${_when(value.toIso8601String())}'),
            onPressed: () async {
              final picked = await _pick(value);
              if (picked != null && mounted) setState(() => set(picked));
            },
          ),
        );
    return _page(
      context,
      widget.app,
      widget.event == null ? 'Create event' : 'Edit event',
      ListView(padding: const EdgeInsets.all(14), children: [
        field(_title, 'Title', max: 80),
        DropdownButtonFormField<String>(
          initialValue: _category,
          decoration: const InputDecoration(labelText: 'Category'),
          items: [for (final c in _categories.entries) DropdownMenuItem(value: c.key, child: Text(c.value))],
          onChanged: (v) => _category = v ?? 'other',
        ),
        const SizedBox(height: 10),
        field(_venue, 'Venue (hall, café, ground or online link)', max: 120),
        field(_city, 'City', max: 60),
        date('Starts', _starts, (d) {
          _starts = d;
          if (_ends == null || !_ends!.isAfter(d)) _ends = d.add(const Duration(hours: 3));
        }),
        date('Ends', _ends, (d) => _ends = d),
        field(_price, 'Ticket price in migCredit (0 = free)', number: true),
        field(_capacity, 'Number of seats', number: true),
        field(_about, 'About the event', lines: 5, max: 4000),
        if (_coverUrl.isNotEmpty) Padding(padding: const EdgeInsets.only(bottom: 8), child: _cover(widget.app, {'coverUrl': _coverUrl})),
        OutlinedButton.icon(
          icon: const Icon(Icons.image_outlined),
          label: Text(_coverUrl.isEmpty ? 'Add cover photo' : 'Change cover photo'),
          onPressed: () async {
            final url = await pickAndUploadPhoto(context, widget.app);
            if (url != null && mounted) setState(() => _coverUrl = url);
          },
        ),
        const SizedBox(height: 10),
        FilledButton(onPressed: _busy ? null : _save, child: Text(widget.event == null ? 'Publish event' : 'Save changes')),
        if (widget.event == null)
          Padding(
            padding: const EdgeInsets.only(top: 8),
            child: Text('A public chatroom is made for your event. Ticket money reaches your wallet a day after it ends.', textAlign: TextAlign.center, style: TextStyle(color: pal.muted, fontSize: 12)),
          ),
      ]),
    );
  }
}

// ── Organizer dashboard ──────────────────────────────────────────────────────
class EventDashboardScreen extends StatefulWidget {
  final AppState app;
  final int eventId;
  const EventDashboardScreen({super.key, required this.app, required this.eventId});
  @override
  State<EventDashboardScreen> createState() => _EventDashboardScreenState();
}

class _EventDashboardScreenState extends State<EventDashboardScreen> {
  Map<String, dynamic>? _d;
  Map<String, dynamic>? _e;
  String _error = '';
  final _update = TextEditingController();
  final _staff = TextEditingController();
  final _find = TextEditingController();

  String get _base => '/events/${widget.eventId}';

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _update.dispose();
    _staff.dispose();
    _find.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final d = await widget.app.api.get('$_base/dashboard');
      final res = await widget.app.api.get(_base);
      if (mounted) setState(() { _d = d; _e = Map<String, dynamic>.from(res['event'] as Map); _error = ''; });
    } catch (e) {
      if (mounted) setState(() => _error = e is ApiException ? e.message : 'Could not load the dashboard');
    }
  }

  Future<void> _do(Future<void> Function() job, [String? done]) async {
    if (!await _try(widget.app, job)) return;
    if (done != null) widget.app.showToast(done);
    await _load();
  }

  Future<void> _copyCsv() async {
    String cell(Object? v) {
      var s = '${v ?? ''}';
      if (s.startsWith(RegExp(r'[=+\-@]'))) s = "'$s";
      return '"${s.replaceAll('"', '""')}"';
    }
    final rows = [
      ['Ticket code', 'Username', 'Name', 'Email', 'Status', 'Paid', 'Bought at', 'Checked in at'],
      for (final a in _maps(_d?['attendees'])) [a['code'], a['username'], a['displayName'], a['email'], a['status'], a['pricePaid'], a['boughtAt'], a['checkedInAt']],
    ];
    await Clipboard.setData(ClipboardData(text: rows.map((r) => r.map(cell).join(',')).join('\n')));
    widget.app.showToast('Attendee list copied (CSV)');
  }

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    final d = _d;
    final e = _e;
    if (d == null || e == null) {
      return _page(context, widget.app, 'Dashboard', Center(child: _error.isEmpty ? const CircularProgressIndicator() : Text(_error, style: TextStyle(color: pal.muted))));
    }
    final st = d['stats'] as Map;
    final full = d['full'] == true;
    final live = e['status'] == 'published' && e['ended'] != true;
    final organizer = e['isOrganizer'] == true;
    final q = _find.text.trim().toLowerCase();
    final all = _maps(d['attendees']);
    final shown = q.isEmpty ? all : all.where((a) => '${a['username']} ${a['displayName']} ${a['email']} ${a['code']}'.toLowerCase().contains(q)).toList();
    final sales = _maps(d['salesByDay']);
    final most = sales.fold<int>(1, (m, s) => _n(s['sold']) > m ? _n(s['sold']) : m);
    Widget stat(String value, String label) => SizedBox(
          width: (MediaQuery.sizeOf(context).width - 40) / 3,
          child: _card(context, Column(children: [
            FittedBox(child: Text(value, style: TextStyle(color: pal.ink, fontSize: 20, fontWeight: FontWeight.w900, fontFamily: 'SpaceGrotesk'))),
            Text(label, textAlign: TextAlign.center, style: TextStyle(color: pal.muted, fontSize: 11.5)),
          ])),
        );
    Widget head(String text) => Text(text, style: TextStyle(color: pal.ink, fontWeight: FontWeight.w900));
    return _page(
      context,
      widget.app,
      'Dashboard',
      RefreshIndicator(
        onRefresh: _load,
        child: ListView(padding: const EdgeInsets.all(12), children: [
          Padding(padding: const EdgeInsets.only(bottom: 10), child: Text('${e['title']}', style: TextStyle(color: pal.ink, fontSize: 17, fontWeight: FontWeight.w900))),
          Wrap(spacing: 8, children: [
            stat('${_n(st['sold'])}/${_n(st['capacity'])}', 'Tickets taken'),
            stat('${_n(st['checkedIn'])}', 'Checked in'),
            stat('${_n(st['sold']) - _n(st['checkedIn'])}', 'Not arrived'),
            if (full) stat('${_n(st['revenue'])}', st['paidOutAt'] != null ? 'Revenue · paid' : 'Revenue 💳'),
            if (full) stat('${_n(st['returned'])}', 'Returned'),
          ]),
          FilledButton.icon(
            icon: const Icon(Icons.qr_code_scanner_rounded),
            label: const Text('Scan tickets'),
            onPressed: () async {
              await _push(context, ScanTicketsScreen(app: widget.app, eventId: widget.eventId));
              if (mounted) _load();
            },
          ),
          if (full) ...[
            Row(children: [
              if (live)
                Expanded(
                  child: OutlinedButton.icon(
                    icon: const Icon(Icons.edit_outlined),
                    label: const Text('Edit'),
                    onPressed: () async {
                      await _push(context, EventFormScreen(app: widget.app, event: e));
                      if (mounted) _load();
                    },
                  ),
                ),
              if (live) const SizedBox(width: 8),
              Expanded(child: OutlinedButton.icon(onPressed: _copyCsv, icon: const Icon(Icons.copy_rounded), label: const Text('Copy CSV'))),
            ]),
            const SizedBox(height: 10),
            if (sales.isNotEmpty)
              _card(context, Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                head('Sales by day'),
                for (final s in sales)
                  Padding(
                    padding: const EdgeInsets.only(top: 6),
                    child: Row(children: [
                      SizedBox(width: 44, child: Text('${s['day']}'.substring(5), style: TextStyle(color: pal.muted, fontSize: 12))),
                      Expanded(child: LinearProgressIndicator(value: _n(s['sold']) / most, minHeight: 10, borderRadius: BorderRadius.circular(999), color: MigColors.brand, backgroundColor: pal.border)),
                      const SizedBox(width: 8),
                      Text('${_n(s['sold'])}', style: TextStyle(color: pal.ink, fontWeight: FontWeight.w800)),
                    ]),
                  ),
              ])),
            if (live)
              _card(context, Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                head('Send an update to ticket holders'),
                const SizedBox(height: 8),
                TextField(controller: _update, maxLength: 300, minLines: 1, maxLines: 3, decoration: const InputDecoration(hintText: 'Gates open at 5 pm…', counterText: '')),
                TextButton.icon(
                  icon: const Icon(Icons.campaign_outlined),
                  label: const Text('Send'),
                  onPressed: () => _do(() async {
                    await widget.app.api.post('$_base/updates', {'message': _update.text});
                    _update.clear();
                  }, 'Update sent'),
                ),
              ])),
            _card(context, Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              head('Door staff'),
              Text('They can scan tickets. They can\'t see revenue or emails.', style: TextStyle(color: pal.muted, fontSize: 12)),
              for (final p in _maps(d['staff']))
                Row(children: [
                  Expanded(child: Text('@${p['username']}', style: TextStyle(color: pal.ink))),
                  if (organizer) TextButton(onPressed: () => _do(() async => await widget.app.api.delete('$_base/staff/${p['id']}')), child: const Text('Remove')),
                ]),
              if (organizer)
                Padding(
                  padding: const EdgeInsets.only(top: 8),
                  child: Row(children: [
                    Expanded(child: TextField(controller: _staff, autocorrect: false, decoration: const InputDecoration(hintText: 'Username'))),
                    TextButton(
                      onPressed: () => _do(() async {
                        await widget.app.api.post('$_base/staff', {'username': _staff.text});
                        _staff.clear();
                      }, 'Door staff added'),
                      child: const Text('Add'),
                    ),
                  ]),
                ),
            ])),
            _card(context, Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              head('Attendees (${all.length})'),
              const SizedBox(height: 8),
              TextField(controller: _find, onChanged: (_) => setState(() {}), decoration: const InputDecoration(prefixIcon: Icon(Icons.search_rounded), hintText: 'Name, username, email or code')),
              if (all.isEmpty) Padding(padding: const EdgeInsets.only(top: 10), child: Text('Nobody yet.', style: TextStyle(color: pal.muted))),
              for (final a in shown.take(300)) ...[
                Divider(color: pal.border),
                Row(children: [
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text('${a['displayName'] ?? a['username']}', style: TextStyle(color: pal.ink, fontWeight: FontWeight.w800)),
                      Text('@${a['username']} · ${a['email']}', style: TextStyle(color: pal.muted, fontSize: 11.5)),
                      Text('${a['code']} · ${_money(a['pricePaid'])} · ${_when(a['boughtAt'])}', style: TextStyle(color: pal.muted, fontSize: 11.5)),
                    ]),
                  ),
                  if (a['status'] == 'used') ...[
                    const Icon(Icons.check_circle_rounded, color: Color(0xFF22C55E)),
                    if (organizer) TextButton(onPressed: () => _do(() async => await widget.app.api.post('$_base/checkin/undo', {'ticketId': a['ticketId']})), child: const Text('Undo')),
                  ] else if (a['status'] == 'cancelled')
                    const Text('Returned', style: TextStyle(color: MigColors.brand, fontSize: 12))
                  else
                    TextButton(
                      onPressed: () => _do(() async {
                        final r = await widget.app.api.post('$_base/checkin', {'code': a['code']});
                        widget.app.showToast('${r['message']}', isError: r['ok'] != true);
                      }),
                      child: const Text('Check in'),
                    ),
                ]),
              ],
              if (shown.length > 300) Text('Search to find the other ${shown.length - 300}.', style: TextStyle(color: pal.muted, fontSize: 12)),
            ])),
            if (live)
              TextButton(
                onPressed: () async {
                  if (!await _confirm(context, 'Cancel this event?', '${_n(st['sold'])} ticket holder(s) will be told and refunded. This can\'t be undone.', 'Cancel event')) return;
                  await _do(() async => await widget.app.api.post('$_base/cancel'), 'Event cancelled');
                },
                child: const Text('Cancel this event'),
              ),
          ],
        ]),
      ),
    );
  }
}

// ── Door scanner ─────────────────────────────────────────────────────────────
class ScanTicketsScreen extends StatefulWidget {
  final AppState app;
  final int eventId;
  const ScanTicketsScreen({super.key, required this.app, required this.eventId});
  @override
  State<ScanTicketsScreen> createState() => _ScanTicketsScreenState();
}

class _ScanTicketsScreenState extends State<ScanTicketsScreen> {
  final _camera = MobileScannerController(formats: const [BarcodeFormat.qrCode]);
  final _code = TextEditingController();
  Map<String, dynamic>? _result;
  String _last = '';
  DateTime _lastSeen = DateTime.fromMillisecondsSinceEpoch(0);
  bool _busy = false;

  @override
  void dispose() {
    _camera.dispose();
    _code.dispose();
    super.dispose();
  }

  void _detected(BarcodeCapture capture) {
    final value = capture.barcodes.isEmpty ? null : capture.barcodes.first.rawValue;
    if (value == null) return;
    final now = DateTime.now();
    // The same code is read once until it leaves the frame for a moment.
    final fresh = value != _last || now.difference(_lastSeen) > const Duration(milliseconds: 1500);
    _lastSeen = now;
    if (fresh && !_busy) {
      _last = value;
      _verify(value);
    }
  }

  Future<void> _verify(String code) async {
    setState(() => _busy = true);
    Map<String, dynamic> result;
    try {
      result = await widget.app.api.post('/events/${widget.eventId}/checkin', {'code': code});
    } catch (e) {
      result = {'ok': false, 'message': e is ApiException ? e.message : 'Could not check that ticket'};
      _last = '';
    }
    if (!mounted) return;
    result['ok'] == true ? HapticFeedback.mediumImpact() : HapticFeedback.vibrate();
    setState(() {
      _result = result;
      _busy = false;
    });
  }

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    final r = _result;
    final ok = r?['ok'] == true;
    final who = r?['attendee'] as Map?;
    return Scaffold(
      backgroundColor: pal.bg,
      appBar: AppBar(title: const Text('Scan tickets')),
      body: ListView(padding: const EdgeInsets.all(12), children: [
        ClipRRect(
          borderRadius: BorderRadius.circular(18),
          child: SizedBox(
            height: MediaQuery.sizeOf(context).height * .45,
            child: MobileScanner(
              controller: _camera,
              onDetect: _detected,
              errorBuilder: (context, error) => Container(
                color: Colors.black,
                alignment: Alignment.center,
                padding: const EdgeInsets.all(20),
                child: const Text('Camera is not available. Type the ticket code below instead.', textAlign: TextAlign.center, style: TextStyle(color: Colors.white)),
              ),
            ),
          ),
        ),
        const SizedBox(height: 12),
        Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(color: r == null ? pal.card : (ok ? const Color(0x3322C55E) : const Color(0x33FF2E63)), borderRadius: BorderRadius.circular(14)),
          child: Column(children: [
            Text(r == null ? 'Point the camera at a ticket QR code.' : '${ok ? '✅' : '⛔'} ${r['message']}', textAlign: TextAlign.center, style: TextStyle(color: pal.ink, fontWeight: FontWeight.w800, fontSize: 16)),
            if (who != null) Text('@${who['username']}${r?['result'] == 'already_used' ? ' · ${_when(who['checkedInAt'])}' : ''}', style: TextStyle(color: pal.muted)),
          ]),
        ),
        const SizedBox(height: 12),
        Row(children: [
          Expanded(child: TextField(controller: _code, autocorrect: false, textCapitalization: TextCapitalization.characters, decoration: const InputDecoration(hintText: 'Or type the ticket code'))),
          const SizedBox(width: 8),
          FilledButton(
            onPressed: _busy ? null : () {
              final code = _code.text.trim();
              if (code.isEmpty) return;
              _code.clear();
              _verify(code);
            },
            child: const Text('Verify'),
          ),
        ]),
      ]),
    );
  }
}
