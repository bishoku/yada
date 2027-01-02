import type { NarrativeBeat } from './narrative';
export type ShowcaseLanguage = 'en' | 'tr';
type Copy = { title: string; category: string; question: string; description: string; features: string[]; steps: string[]; assumption: string };
export type Example = { id: string; color: string; beats: NarrativeBeat[]; sourceFile?: string; en: Copy; tr: Copy };
export const examples: Example[] = [
  { id: 'checkout', color: '#5046e5', beats: [{ sequences: ['step1','step2'] }, { sequences: ['step3','step4'] }, { sequences: ['step6','step7'] }, { sequences: ['step5'] }], en: {
    title: 'Checkout & the read model', category: 'Data consistency',
    question: 'Why is a saved order missing from order history?',
    description: 'Follow a write, an asynchronous event and the projection that updates the read model. See why a read can arrive before the projection catches up.',
    features: ['Asynchronous events', 'Card components', 'Read / write paths'],
    steps: ['The shopper places an order and Commands saves it in the write store.', 'Commands publishes an event. Queue delivery and projection take time.', 'The shopper requests order history while the read model is still catching up.', 'The projector updates the read model independently of the query.'],
    assumption: 'Illustrative timings. This example models the propagation delay; it does not implement an atomic outbox or predict production latency.',
  }, tr: {
    title: 'Checkout ve okuma modeli', category: 'Veri tutarlılığı',
    question: 'Kaydedilen sipariş neden geçmişte henüz görünmüyor?',
    description: 'Yazma işlemini, asenkron olayı ve okuma modelini güncelleyen projeksiyonu izleyin. Bir sorgunun güncellemeden önce nasıl ulaşabildiğini görün.',
    features: ['Asenkron olaylar', 'Kart bileşenler', 'Okuma / yazma yolları'],
    steps: ['Müşteri sipariş verir; Commands siparişi yazma deposuna kaydeder.', 'Commands bir olay yayınlar. Kuyruk teslimi ve projeksiyon zaman alır.', 'Okuma modeli güncellenirken müşteri sipariş geçmişini sorgular.', 'Projector, sorgudan bağımsız olarak okuma modelini günceller.'],
    assumption: 'Süreler anlatım amaçlıdır. Bu örnek yayılım gecikmesini modeller; atomik outbox uygulamaz ve üretim gecikmesini tahmin etmez.',
  } },
  { id: 'saga', color: '#c43c56', beats: [{ sequences: ['place'] }, { sequences: ['reserve'] }, { sequences: ['authorize','declined'] }, { sequences: ['release','failed'] }], en: {
    title: 'SAGA compensation', category: 'Failure recovery',
    question: 'Payment failed. What happens to the reserved stock?',
    description: 'An order saga reserves inventory, receives a payment rejection and explicitly releases the reservation before rejecting the order.',
    features: ['Compensating action', 'Request & response', 'Timed annotations'],
    steps: ['The shopper submits an order to the saga coordinator.', 'Inventory reserves stock and acknowledges the reservation.', 'Payment authorization is requested and declined.', 'The coordinator releases the reservation, waits for acknowledgement, then rejects the order.'],
    assumption: 'The compensation succeeds in this walkthrough. Retrying a failed compensation is a separate scenario. Compensation is a business action, not a distributed database rollback.',
  }, tr: {
    title: 'SAGA telafi akışı', category: 'Hata sonrası toparlanma',
    question: 'Ödeme başarısız. Rezerve edilen stok ne olacak?',
    description: 'Sipariş sagası stok ayırır, ödeme reddi alır ve siparişi reddetmeden önce rezervasyonu açık bir telafi işlemiyle kaldırır.',
    features: ['Telafi işlemi', 'İstek ve yanıt', 'Zamanlanmış notlar'],
    steps: ['Müşteri siparişi saga koordinatörüne gönderir.', 'Inventory stok ayırır ve rezervasyonu onaylar.', 'Ödeme yetkilendirmesi istenir ve reddedilir.', 'Koordinatör rezervasyonu kaldırır, onayı bekler ve siparişi reddeder.'],
    assumption: 'Bu anlatımda telafi başarılıdır. Başarısız telafinin yeniden denenmesi ayrı bir senaryodur. Telafi bir iş işlemidir; dağıtık veritabanı rollback işlemi değildir.',
  } },
  { id: 'bff', color: '#00866b', beats: [{ sequences: ['request'], phase: 'outbound' }, { sequences: ['profile-call'] }, { sequences: ['catalog-call'] }, { sequences: ['request'], phase: 'return' }], en: {
    title: 'Parallel calls through a BFF', category: 'API composition',
    question: 'How does one mobile request become two parallel calls?',
    description: 'A mobile backend calls Profile and Catalog together. Each response returns independently; the outer request completes after both have finished.',
    features: ['Parallel calls', 'Nested round trips', 'Processing time'],
    steps: ['The mobile app asks its BFF for the home feed.', 'In parallel, the BFF fetches the profile. This response returns first.', 'In parallel, the BFF fetches products. This call takes longer.', 'After both responses arrive, the BFF returns the assembled feed.'],
    assumption: 'Both downstream services succeed. The durations illustrate waiting for the slower call. Timeouts, partial responses and fallbacks are separate policies.',
  }, tr: {
    title: 'BFF ile paralel çağrılar', category: 'API birleştirme',
    question: 'Bir mobil istek nasıl iki paralel çağrıya dönüşür?',
    description: 'Mobil backend, Profile ve Catalog servislerini birlikte çağırır. Yanıtlar bağımsız döner; dıştaki istek iki çağrı da tamamlandığında sonuçlanır.',
    features: ['Paralel çağrılar', 'İç içe istek / yanıt', 'İşlem süresi'],
    steps: ['Mobil uygulama BFF üzerinden ana sayfa akışını ister.', 'BFF paralel olarak profili getirir. Bu çağrı daha önce yanıt verir.', 'BFF paralel olarak ürünleri getirir. Bu çağrı daha uzun sürer.', 'İki yanıt da gelince BFF birleştirilmiş sonucu döner.'],
    assumption: 'İki servis de başarılıdır. Süreler yavaş çağrıyı beklemeyi göstermek içindir. Zaman aşımı, kısmi yanıt ve yedek akışlar ayrı politikalardır.',
  } },
  { id: 'cache', color: '#087b70', beats: [{ sequences: ['miss-request'], phase: 'outbound' }, { sequences: ['cache-miss'] }, { sequences: ['database-read','cache-fill'] }, { sequences: ['miss-request'], phase: 'return' }, { sequences: ['hit-request','cache-hit'] }], en: {
    title: 'Cache-aside: miss & hit', category: 'Caching',
    question: 'When does a product request need the database?',
    description: 'Follow two requests for the same product. A cache miss loads and caches the value; the next request finds it in Redis.',
    features: ['Cache miss / hit', 'Nested round trips', 'Two requests'],
    steps: ['The first request reaches the Product API.', 'Redis has no cached product, so the lookup returns a miss.', 'The API reads the product from PostgreSQL and fills the cache.', 'The API returns the loaded product to the shopper.', 'The next request gets a cache hit and returns without a database call.'],
    assumption: 'Both requests succeed and the cached value remains valid between them. Expiry, invalidation and concurrent misses are separate scenarios. Durations are illustrative.',
  }, tr: {
    title: 'Cache-aside: miss ve hit', category: 'Önbellekleme',
    question: 'Ürün isteği ne zaman veritabanına gider?',
    description: 'Aynı ürün için iki isteği izleyin. İlk istek veriyi veritabanından alıp önbelleğe yazar; sonraki istek Redis’te bulur.',
    features: ['Cache miss / hit', 'İç içe istek / yanıt', 'İki istek'],
    steps: ['İlk istek Product API’ye ulaşır.', 'Redis’te ürün bulunamaz; sorgu cache miss ile döner.', 'API ürünü PostgreSQL’den okur ve önbelleğe yazar.', 'API yüklenen ürünü müşteriye döner.', 'Sonraki istek cache hit alır ve veritabanına gitmeden sonuçlanır.'],
    assumption: 'İki istek de başarılıdır; aralarında önbellek geçerli kalır. Süre aşımı, geçersizleştirme ve eş zamanlı miss ayrı senaryolardır. Süreler temsilidir.',
  } },
  { id: 'retry', color: '#b96816', beats: [{ sequences: ['publish'] }, { sequences: ['attempt-1','reject-1'] }, { sequences: ['attempt-2','reject-2','attempt-3','reject-3'] }, { sequences: ['dead-letter'] }], en: {
    title: 'Retry & dead-letter queue', category: 'Failure recovery',
    question: 'Where does a message go after repeated failures?',
    description: 'A worker fails three deliveries. The queue waits between retries, then routes the job to a dead-letter queue for inspection.',
    features: ['Bounded retries', 'Backoff gaps', 'Dead-letter routing'],
    steps: ['The producer publishes a job to the queue.', 'The first delivery fails and the worker rejects it.', 'Two further deliveries fail, with a wait before each retry.', 'After the third failure, the job moves to the dead-letter queue.'],
    assumption: 'This models a configured three-attempt policy. The waits are illustrative. DLQ routing does not automatically fix or replay a failed job.',
  }, tr: {
    title: 'Retry ve dead-letter queue', category: 'Hata sonrası toparlanma',
    question: 'Bir mesaj tekrar tekrar başarısız olursa nereye gider?',
    description: 'Worker üç teslimde de başarısız olur. Kuyruk denemeler arasında bekler; ardından işi incelenmesi için dead-letter queue’ya aktarır.',
    features: ['Sınırlı deneme', 'Bekleme aralıkları', 'Dead-letter yönlendirme'],
    steps: ['Producer işi kuyruğa yayınlar.', 'İlk teslim başarısız olur; worker teslimi reddeder.', 'Her denemeden önce beklenerek iki teslim daha yapılır ve reddedilir.', 'Üçüncü hatadan sonra iş dead-letter queue’ya aktarılır.'],
    assumption: 'Üç denemelik yapılandırılmış bir politika gösterilir. Beklemeler temsilidir. DLQ yönlendirmesi hatalı işi otomatik düzeltmez veya tekrar oynatmaz.',
  } },
  { id: 'outbox', color: '#8350ad', beats: [{ sequences: ['order-request','commit'] }, { sequences: ['accepted'] }, { sequences: ['relay-read','event-publish','mark-published'] }, { sequences: ['consume'] }], en: {
    title: 'Transactional Outbox', category: 'Reliable messaging',
    question: 'How can an order commit before its event is published?',
    description: 'Write the order and outbox record in one local transaction. A polling relay publishes the event later and a consumer processes it independently.',
    features: ['Local transaction', 'Polling relay', 'Asynchronous delivery'],
    steps: ['Orders commits the order and its outbox event in the same database transaction.', 'After the commit, the shopper receives an acceptance response.', 'The relay reads pending rows, publishes the event and marks it as published.', 'The broker delivers the event to the consumer. Delivery can overlap the relay’s bookkeeping.'],
    assumption: 'The example uses a polling relay, not Debezium CDC. Publication and marking are separate operations, so delivery may repeat; consumers need idempotent handling. Failure recovery is not shown.',
  }, tr: {
    title: 'Transactional Outbox', category: 'Güvenilir mesajlaşma',
    question: 'Olay yayınlanmadan sipariş nasıl kaydedilebilir?',
    description: 'Sipariş ve outbox kaydı tek yerel işlemde yazılır. Polling relay olayı daha sonra yayınlar; tüketici bağımsız olarak işler.',
    features: ['Yerel transaction', 'Polling relay', 'Asenkron teslim'],
    steps: ['Orders, siparişi ve outbox olayını aynı veritabanı işleminde kaydeder.', 'Commit sonrasında müşteriye kabul yanıtı döner.', 'Relay bekleyen kayıtları okur, olayı yayınlar ve yayınlandı olarak işaretler.', 'Broker olayı tüketiciye teslim eder. Teslim, relay’in işaretleme işlemiyle örtüşebilir.'],
    assumption: 'Örnekte Debezium CDC yerine polling relay kullanılır. Yayınlama ve işaretleme ayrı işlemler olduğu için teslim tekrarlanabilir; tüketicinin idempotent işlemesi gerekir. Hata sonrası toparlanma gösterilmez.',
  } },
  { id: 'trace', color: '#166f9c', sourceFile: 'trace-source.json', beats: [{ sequences: ['trace-inventory','trace-payment'], phase: 'outbound' }, { sequences: ['trace-inventory','trace-db'], phase: 'return' }, { sequences: ['trace-payment'], phase: 'return' }], en: {
    title: 'OpenTelemetry trace replay', category: 'Imported traces',
    question: 'Which calls overlap in a recorded request?',
    description: 'A synthetic OTLP trace imported through YADA’s OpenTelemetry adapter. Explore concurrent Inventory and Payment calls, plus a nested database operation.',
    features: ['OTLP import', 'Recorded offsets', 'Parallel spans'],
    steps: ['The trace starts Inventory and Payment calls at the same recorded offset.', 'Inventory reads stock from PostgreSQL and completes first.', 'Payment remains in flight after Inventory has finished, then completes.'],
    assumption: 'This is a synthetic seven-second trace, not production telemetry. Recorded span offsets and durations are preserved. The animated return paths do not measure separate network transit times.',
  }, tr: {
    title: 'OpenTelemetry izini oynat', category: 'İçe aktarılan izler',
    question: 'Kaydedilen bir istekte hangi çağrılar örtüşüyor?',
    description: 'YADA’nın OpenTelemetry adaptörüyle içe aktarılan sentetik bir OTLP izi. Paralel Inventory ve Payment çağrılarını ve içteki veritabanı işlemini inceleyin.',
    features: ['OTLP içe aktarma', 'Kayıt zamanlaması', 'Paralel span’ler'],
    steps: ['İzde Inventory ve Payment çağrıları aynı kayıt anında başlar.', 'Inventory, PostgreSQL’den stoku okur ve önce tamamlanır.', 'Inventory tamamlandıktan sonra Payment devam eder ve daha sonra tamamlanır.'],
    assumption: 'Bu, üretim telemetrisi olmayan yedi saniyelik sentetik bir izdir. Span başlangıçları ve süreleri korunur. Dönüş animasyonu ayrı ağ geçiş sürelerini ölçmez.',
  } },

];
export function exampleFromSearch(search: string) {
  return examples.find(item => item.id === new URLSearchParams(search).get('example')) ?? examples[0];
}
export function assetUrl(id: string, extension: 'png' | 'dproj') {
  return `${import.meta.env.BASE_URL}showcase/${id}.${extension}`;
}
