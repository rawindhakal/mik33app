// Events outside the Events tab: the chip on a post that tags an event, the cards mixed into
// the feed (paid ones are marked Sponsored), and the picker the composer uses.
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';
import '../core/api_service.dart';
import '../core/app_state.dart';
import '../core/theme.dart';
import '../screens/events_screen.dart';
import 'photo_tools.dart';
import 'shared_post.dart';

const _months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const _days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

String eventWhen(Object? iso) {
  final d = DateTime.tryParse('${iso ?? ''}')?.toLocal();
  if (d == null) return '';
  final h = d.hour % 12 == 0 ? 12 : d.hour % 12;
  return '${_days[d.weekday - 1]} ${d.day} ${_months[d.month - 1]}, $h:${d.minute.toString().padLeft(2, '0')} ${d.hour < 12 ? 'AM' : 'PM'}';
}

String eventMoney(Object? v) {
  final n = (v as num?)?.toInt() ?? 0;
  return n == 0 ? 'Free' : '$n 💳';
}

String eventPlace(Map e) => [e['venue'], e['city']].where((x) => '${x ?? ''}'.isNotEmpty).join(', ');

String interestNames(Map e) {
  final names = ((e['interestedNames'] as List?) ?? const []).map((n) => '@$n').toList();
  return names.isEmpty ? '' : '${names.join(', ')} ${names.length > 1 ? 'are' : 'is'} interested';
}

Future<void> openEventPage(BuildContext context, AppState app, int id) =>
    Navigator.of(context).push(MaterialPageRoute(builder: (_) => EventScreen(app: app, eventId: id)));

/// A Google Calendar "new event" link.
Future<void> addToCalendar(Map e) {
  String d(Object? iso) => (DateTime.tryParse('$iso') ?? DateTime.now()).toUtc().toIso8601String().replaceAll(RegExp(r'[-:]|\.\d+'), '');
  return launchUrl(
    Uri.https('calendar.google.com', '/calendar/render', {'action': 'TEMPLATE', 'text': '${e['title']}', 'dates': '${d(e['startsAt'])}/${d(e['endsAt'])}', 'location': eventPlace(e)}),
    mode: LaunchMode.externalApplication,
  );
}

Widget _picture(AppState app, Object? url, {double? width, double? height}) {
  final fallback = Container(width: width, height: height, alignment: Alignment.center, color: const Color(0x228B5CF6), child: const Text('🎟️', style: TextStyle(fontSize: 24)));
  return '${url ?? ''}'.isEmpty ? fallback : Image.network(photoUrl(app, '$url'), width: width, height: height, fit: BoxFit.cover, errorBuilder: (_, _, _) => fallback);
}

/// The small event line under a post that tags one.
class EventChip extends StatelessWidget {
  final AppState app;
  final Map<String, dynamic> event;
  const EventChip({super.key, required this.app, required this.event});

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    final state = event['status'] == 'cancelled' ? 'Cancelled' : event['ended'] == true ? 'Finished' : eventMoney(event['price']);
    return Padding(
      padding: const EdgeInsets.only(top: 8),
      child: Material(
        color: pal.surfaceSoft,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14), side: BorderSide(color: pal.border)),
        child: InkWell(
          borderRadius: BorderRadius.circular(14),
          onTap: () => openEventPage(context, app, (event['id'] as num).toInt()),
          child: Padding(
            padding: const EdgeInsets.all(8),
            child: Row(children: [
              ClipRRect(borderRadius: BorderRadius.circular(10), child: _picture(app, event['coverUrl'], width: 48, height: 48)),
              const SizedBox(width: 10),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text('${event['title']}', maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: pal.ink, fontWeight: FontWeight.w800, fontSize: 13.5)),
                  Text('${eventWhen(event['startsAt'])} · ${eventPlace(event)}', maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: pal.muted, fontSize: 12)),
                ]),
              ),
              const SizedBox(width: 8),
              Text(state, style: const TextStyle(color: MigColors.brand, fontWeight: FontWeight.w800, fontSize: 12)),
            ]),
          ),
        ),
      ),
    );
  }
}

/// "Interested" toggle. It keeps its own state, so it works on any card.
class InterestButton extends StatefulWidget {
  final AppState app;
  final Map<String, dynamic> event;
  final bool compact;
  const InterestButton({super.key, required this.app, required this.event, this.compact = false});

  @override
  State<InterestButton> createState() => _InterestButtonState();
}

class _InterestButtonState extends State<InterestButton> {
  late bool _on = widget.event['interested'] == true;
  late int _count = (widget.event['interestedCount'] as num?)?.toInt() ?? 0;
  bool _busy = false;

  Future<void> _toggle() async {
    setState(() => _busy = true);
    try {
      final r = await widget.app.api.post('/events/${widget.event['id']}/interest', {});
      _on = r['interested'] == true;
      _count = (r['interestedCount'] as num).toInt();
      if (_on) widget.app.showToast('We will remind you before it starts');
    } catch (e) {
      widget.app.showToast(e is ApiException ? e.message : 'Something went wrong', isError: true);
    }
    if (mounted) setState(() => _busy = false);
  }

  @override
  Widget build(BuildContext context) => OutlinedButton(
        style: OutlinedButton.styleFrom(
          foregroundColor: _on ? const Color(0xFFF59E0B) : null,
          padding: EdgeInsets.symmetric(horizontal: widget.compact ? 6 : 14),
          minimumSize: Size(0, widget.compact ? 34 : 44),
        ),
        onPressed: _busy ? null : _toggle,
        child: Text('${_on ? '★' : '☆'} Interested${_count > 0 ? ' · $_count' : ''}', maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: widget.compact ? 11.5 : 14)),
      );
}

/// A card mixed into the feed.
class EventFeedCard extends StatelessWidget {
  final AppState app;
  final Map<String, dynamic> event;
  final bool sponsored;
  final VoidCallback onHidden;
  const EventFeedCard({super.key, required this.app, required this.event, required this.sponsored, required this.onHidden});

  int get _id => (event['id'] as num).toInt();

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    final km = event['distanceKm'];
    final label = sponsored ? 'SPONSORED' : km is num && km <= 100 ? 'EVENT NEAR YOU' : 'DISCOVER EVENTS';
    void open() {
      if (sponsored) app.api.post('/events/$_id/tap', {}).ignore();
      openEventPage(context, app, _id);
    }
    return Container(
      margin: const EdgeInsets.only(bottom: 14),
      padding: const EdgeInsets.all(8),
      decoration: BoxDecoration(color: pal.card, borderRadius: BorderRadius.circular(16), border: Border.all(color: sponsored ? const Color(0xFFF59E0B) : pal.border)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          Expanded(child: Text(label, style: TextStyle(color: pal.muted, fontSize: 10.5, fontWeight: FontWeight.w800, letterSpacing: 0.4))),
          InkResponse(
            onTap: () async {
              try {
                await app.api.post('/events/$_id/hide', {});
                onHidden();
              } catch (e) {
                app.showToast(e is ApiException ? e.message : 'Something went wrong', isError: true);
              }
            },
            child: Icon(Icons.close_rounded, size: 17, color: pal.muted, semanticLabel: 'Not interested in this event'),
          ),
        ]),
        const SizedBox(height: 6),
        InkWell(
          onTap: open,
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            ClipRRect(borderRadius: BorderRadius.circular(12), child: AspectRatio(aspectRatio: 16 / 10, child: _picture(app, event['coverUrl']))),
            const SizedBox(height: 6),
            Text(eventWhen(event['startsAt']), style: const TextStyle(color: MigColors.brand, fontWeight: FontWeight.w800, fontSize: 12)),
            Text('${event['title']}', maxLines: 2, overflow: TextOverflow.ellipsis, style: TextStyle(color: pal.ink, fontWeight: FontWeight.w800, fontSize: 14)),
            Text('📍 ${eventPlace(event)}', maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: pal.muted, fontSize: 12)),
            Text(eventMoney(event['price']), style: TextStyle(color: pal.muted, fontSize: 12)),
            if (interestNames(event).isNotEmpty) Text(interestNames(event), maxLines: 2, style: TextStyle(color: pal.muted, fontSize: 11.5)),
          ]),
        ),
        const SizedBox(height: 6),
        Row(children: [
          Expanded(child: InterestButton(app: app, event: event, compact: true)),
          IconButton(tooltip: 'Share', visualDensity: VisualDensity.compact, icon: const Icon(Icons.share_outlined, size: 19), onPressed: () => showShareEventSheet(context, app, event)),
        ]),
      ]),
    );
  }
}

/// Lets the composer pick an upcoming event to tag.
Future<Map<String, dynamic>?> pickEvent(BuildContext context, AppState app) async {
  List<Map<String, dynamic>> events;
  try {
    events = (((await app.api.get('/events'))['events'] as List?) ?? const []).whereType<Map>().map((m) => Map<String, dynamic>.from(m)).toList();
  } catch (e) {
    app.showToast(e is ApiException ? e.message : 'Could not load events', isError: true);
    return null;
  }
  if (!context.mounted) return null;
  // Your own events and the ones you hold a ticket for come first.
  bool mine(Map e) => e['isOrganizer'] == true || e['myTicket'] != null;
  events = [...events.where(mine), ...events.where((e) => !mine(e))];
  var query = '';
  return showModalBottomSheet<Map<String, dynamic>>(
    context: context,
    isScrollControlled: true,
    showDragHandle: true,
    builder: (ctx) => StatefulBuilder(builder: (ctx, setS) {
      final shown = events.where((e) => '${e['title']} ${eventPlace(e)}'.toLowerCase().contains(query)).toList();
      return Padding(
        padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(ctx).bottom),
        child: SizedBox(
          height: MediaQuery.sizeOf(ctx).height * 0.6,
          child: Column(children: [
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16),
              child: TextField(decoration: const InputDecoration(prefixIcon: Icon(Icons.search_rounded), hintText: 'Search events'), onChanged: (v) => setS(() => query = v.trim().toLowerCase())),
            ),
            Expanded(
              child: events.isEmpty
                  ? const Center(child: Text('There are no upcoming events.'))
                  : ListView(children: [
                      for (final e in shown)
                        ListTile(title: Text('${e['title']}'), subtitle: Text('${eventWhen(e['startsAt'])} · ${eventPlace(e)}'), onTap: () => Navigator.pop(ctx, e)),
                    ]),
            ),
          ]),
        ),
      );
    }),
  );
}
