/// Domain label maps ported verbatim from apps/web/app/booking-labels.ts
/// and the status/service names in bookings.tsx. AppLanguage itself lives in
/// state/language_provider.dart (re-exported by i18n/t.dart).

library;

class BilingualLabel {
  const BilingualLabel(this.en, this.bn);
  final String en;
  final String bn;

  String forLanguage(bool bangla) => bangla ? bn : en;
}

typedef TripDirectionKind = String; // 'oneWay' | 'roundTrip'

const tripDirectionLabels = {
  'oneWay': BilingualLabel('One way', 'একমুখী'),
  'roundTrip': BilingualLabel('Round trip', 'যাওয়া-আসা'),
};

const airportTransferLabels = {
  'pickup': BilingualLabel('Airport pickup', 'বিমানবন্দর থেকে'),
  'dropoff': BilingualLabel('Airport drop-off', 'বিমানবন্দরে যাওয়া'),
};

/// Airport transfer direction for a destination zone: an airport destination
/// means the airport is the drop-off.
String airportDirectionForDestination(String zone) =>
    zone == 'airport' || zone.startsWith('airport-') ? 'dropoff' : 'pickup';

class VehicleLabel {
  const VehicleLabel(this.en, this.bn, this.seats, this.asset);
  final String en;
  final String bn;
  final int seats;
  final String asset;
}

const vehicles = <String, VehicleLabel>{
  'sedan': VehicleLabel('Sedan (Private)', 'সেডান (প্রাইভেট)', 4, 'assets/vehicles/sedan.png'),
  'mpv': VehicleLabel('Noah', 'নোয়াহ', 6, 'assets/vehicles/mpv.png'),
  'hiace': VehicleLabel('Hiace', 'হাইএস', 11, 'assets/vehicles/hiace.png'),
  'micro': VehicleLabel('Micro', 'মাইক্রোবাস', 7, 'assets/vehicles/micro.png'),
  'coaster': VehicleLabel('Coaster', 'কোস্টার', 22, 'assets/vehicles/coaster.png'),
  'suv': VehicleLabel('SUV', 'এসইউভি', 4, 'assets/vehicles/suv.png'),
};

const zoneNames = <String, BilingualLabel>{
  'dhaka': BilingualLabel('Dhaka city', 'ঢাকা শহর'),
  'airport': BilingualLabel('Dhaka airport', 'ঢাকা বিমানবন্দর'),
  'savar': BilingualLabel('Savar', 'সাভার'),
  'gazipur': BilingualLabel('Gazipur', 'গাজীপুর'),
  'narayanganj': BilingualLabel('Narayanganj', 'নারায়ণগঞ্জ'),
};

/// Booking statuses, from bookings.tsx statusNames.
const statusNames = <String, BilingualLabel>{
  'HELD': BilingualLabel('On hold', 'সংরক্ষিত'),
  'CONFIRMED': BilingualLabel('Confirmed', 'নিশ্চিত'),
  'IN_PROGRESS': BilingualLabel('In progress', 'চলমান'),
  'COMPLETED': BilingualLabel('Completed', 'সম্পন্ন'),
  'CANCELLED': BilingualLabel('Cancelled', 'বাতিল'),
  'EXPIRED': BilingualLabel('Expired', 'মেয়াদ শেষ'),
  'NO_SHOW': BilingualLabel('Missed pickup', 'যাত্রা হয়নি'),
};

const serviceNames = <String, BilingualLabel>{
  'city': BilingualLabel('City Package', 'সিটি প্যাকেজ'),
  'interdistrict': BilingualLabel('Inter City', 'শহর থেকে শহর'),
  'airport': BilingualLabel('Airport Transfer', 'বিমানবন্দর ট্রান্সফার'),
  'return': BilingualLabel('Round trip', 'যাওয়া-আসা'),
};

/// "Active" bookings keep resources; used by the All/Active/Past filter.
bool isActiveBookingStatus(String status) =>
    status == 'HELD' || status == 'CONFIRMED' || status == 'IN_PROGRESS';
