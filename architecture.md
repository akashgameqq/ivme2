# İvme — uygulama mimarisi

## Ürün ve mevcut teknik temel

İvme, Expo Router ve React Native ile geliştirilmiş Türkçe, Android/iOS odaklı kişisel gelişim uygulamasıdır. Teknik temel Expo SDK 58.1.3, React 19.3.0, React Native 0.88.2, TypeScript, NativeWind 4.2.7, Express/tRPC, Drizzle/MySQL ve React Query'dir. Uygulama ekranları `app/`, ortak arayüz `components/`, cihaz içi iş mantığı ve yerel saklama `lib/`, sunucu işlemleri `server/`, veritabanı şeması ve additive migration'lar `drizzle/` altındadır. Web Preview, native mikrofon veya cihaz içi çıkarımı doğrulamaz.

Expo Go, genel uygulama ekranlarını ve desteklenen Expo modüllerini denemek içindir. Expo Go'ya özgü `expoGoConfig` işareti kullanılır; `ExecutionEnvironment.StoreClient` hem Expo Go hem de geliştirme istemcileri için geçerli olduğundan tek başına ayırt edici değildir. `llama.rn`, Whisper/PCM ve Health Connect yalnızca özellik çağrısında ve Expo Go dışında yüklenir; bu özellikler Expo Go'da açıkça devre dışı bırakılır ve özel geliştirme derlemesi gerektirir.

## Görsel sistem

Mevcut koyu, minimal ve kart tabanlı arayüz korunur. Sıcak amber vurgu eylemi; yeşil güvenli/başarılı durumu; koyu yüzeyler dinlenme alanlarını temsil eder. Tek elle, portre kullanım; kısa metinler; belirgin birincil eylemler; küçük ekranda erişilebilir dokunma hedefleri temel tasarım ilkeleridir. Hareket yalnızca durum değişimini açıklamak için ölçülü kullanılır. Başlıklar güçlü ve kısa; yardımcı metinler Türkçe, sakin ve yargılamayan tondadır.

## Canlı sesli asistan akışı

Koç ekranı mevcut yazılı sohbet ve seçili AI sağlayıcısını kullanmaya devam eder. Kullanıcı mikrofon düğmesine dokunarak konuşmayı başlatır ve bitirir; yerel 16 kHz mono PCM akışı `@fugood/react-native-audio-pcm-stream` üzerinden alınır ve `whisper.rn` ile cihazda Türkçe transkripsiyon yapılır. Uygulama `audioOutputPath` vermez; incelenen Whisper 0.7.4 kaynak kodu WAV yazıcısını yalnızca bu yol ve bir filesystem adapter'ı sağlandığında başlatır. Ses dosyası kaydı bu akışta etkinleştirilmez; transcript loglanmaz. Kullanıcı durdurduğunda PCM yakalama önce kapanır; transcriber etkin kalırken son dilim sıraya alınır, kuyruk boşalana kadar beklenir ve ancak sonra transcriber/kaynaklar bırakılır. Uygulama arka plana giderse veya ekran kapanırsa oturum iptal edilip transcript atılır; dış sağlayıcıya gönderilmez. Varsayılan sesli yanıt işletim sisteminin `expo-speech` TTS özelliğidir. Whisper ve mikrofon akışı yalnızca özel geliştirme derlemesinde bulunur; Expo Go'da düğme kapalıdır ve yerel konuşma çalışıyormuş gibi gösterilmez.

Konuşma çıktısı önce dar kapsamlı, kural tabanlı Türkçe komut ayrıştırıcısına verilir. Desteklenen net komutlar düzenlenebilir bir kayıt taslağına dönüşür; kullanıcı düzenleyebilir, iptal edebilir veya ayrı bir açık “Kaydı onayla” eylemiyle saklayabilir. Belirsiz/uyumsuz metin otomatik kayda dönüşmez. İlk örnek “Bugün 8 saat uyudum” komutudur.

## Sağlık verisi sınırları

Manuel uyku günlüğü `WellnessSnapshot` içinde kilo, öğün ve su gibi cihazda saklanır; oturum açılmış kullanıcı için yalnızca bu manuel kayıt uygulama hesabına senkronize edilir. Manuel uyku kayıtları Health Connect verisinden ayrı işaretlenir ve ayrı UI'da gösterilir. Health Connect ekranı, yalnızca kullanıcının başlattığı, izinleri verilmiş son 7 günlük cihaz özetini geçici gösterir; Health Connect kayıtları snapshot'a, hesaba veya sunucuya yazılmaz. HONOR verisine yalnız Android Health Connect'in desteklenen izinli yolu üzerinden erişilir; özel HONOR uygulama veritabanı/API'si kullanılmaz.

## Dış servisler ve gizlilik

Yerel konuşma tanıma ve cihaz TTS varsayılandır; ses dosyası, transcript veya API anahtarı İvme sunucusuna aktarılmaz. Kullanıcı mevcut AI sağlayıcısını seçtiyse koç yanıtı için yalnızca transcript/message o seçili servise gönderilir ve bunun bulut aktarımı UI'da açıklanır. ElevenLabs bu çalışmada etkinleştirilmez, anahtar istenmez veya servis çağrısı yapılmaz; gelecekte eklenecekse ayrı açık seçim/aktarım bildirimi ve cihazdaki güvenli anahtar saklama gerekir.

## Test ve native doğrulama

Saf komut ayrıştırma ve veri kuralları Vitest ile sınanır. SQL şema/migration ve sunucu bütünleşme testleri yalnızca `manus-webdev-test` izole veritabanında çalıştırılır; `pnpm db:push` paylaşılan ortamda kullanılmaz. Android native derleme, gerçek cihaz mikrofon izni, `whisper.rn` çıkarımı, model indirme ve Health Connect/HONOR verisi ayrıca gerçek development build/cihazda doğrulanmadıkça başarılı sayılmaz.
