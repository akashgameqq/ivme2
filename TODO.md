# Uygulama çıktıları

## Expo SDK 58 ve Expo Go
- [x] Expo SDK 57'den SDK 58'e geçiş: Expo 58.1.3, React 19.3.0, React Native 0.88.2, NativeWind 4.2.7 ve uyumlu Expo paketleri; kilit dosyası yenilendi.
- [x] Expo Go'ya özgü ortam işaretiyle uygulama kabuğu, koç metin sohbeti ve standart ekranlar açılmaya devam etsin. `llama.rn`, Whisper/PCM ve Health Connect Expo Go başlangıcında yüklenmesin; ilgili özellikler kapalı ve özel geliştirme derlemesi gerektiği açık olsun.
- [x] SDK 58 tür uyumluluğu ve doğrulama: `pnpm check`, `pnpm test` (84 başarılı, 3 atlandı), `pnpm lint`, `pnpm build`, `npx expo install --check`, `npx expo-doctor@latest` (20/20) ve Expo Web statik dışa aktarımı geçti. Web Preview ekranları yüklenerek kontrol edildi.
- [~] Expo Go QR kodunu gerçek telefonda tarayarak uygulamanın açılışını doğrula; bu bulut ortamı telefondaki Expo Go oturumunu doğrulayamaz.

## Hesap ve kişisel verilerin saklanması
- [~] Kullanıcı, uygulamadaki Manus OAuth oturumu ile kişisel hesabına bağlanabilsin; görevler, programlar, tamamlanma geçmişi, kilo, öğün, su ve ilerleme verileri kullanıcıya özel olarak kalıcı veritabanında saklansın ve oturumlar/cihazlar arasında geri yüklensin. OAuth/şema/senkronizasyon kodu ve additive migration hazır; gerçek bir kullanıcı oturumuyla cihazlar arası akış bu ortamda denenmedi.
- [x] Uygulama, oturum açılmamış kullanıcıya verilerin bu cihazda saklanacağını açıkça göstersin; kullanıcı uygulamanın temel günlük takip akışını kullanabilsin.

## Programlar, günlük görevler ve takvim
- [x] Kullanıcı günlük programlar ve takvim tabanlı planlar oluşturabilsin, görüntüleyebilsin, düzenleyebilsin ve silebilsin.
- [x] Kullanıcı programlara görev ekleyebilsin; görev başlığı, tarih, saat, süre, tekrar ve not alanlarını sonradan herhangi bir ekrandan düzenleyebilsin.
- [x] Kullanıcı görevleri yapıldı veya yapılmadı olarak işaretleyebilsin; günlük tamamlanma oranı belirgin ilerleme göstergeleriyle güncellensin.
- [x] Ana ekranda bugünün programı ve sıradaki görevler görüntülensin; görevler ana ekrandan hızlıca tamamlanabilsin.
- [x] Aylık ve günlük takvim görünümlerinde planlar, tamamlanan görevler ve kaçırılan görevler ayırt edilebilsin; ilgili güne dokununca o günün görevleri ve durumları görülebilsin.

## İlerleme ve düzenli kalma yardımcıları
- [x] Kullanıcı tamamlanma serisini, düzenlilik özetini, haftalık ilerlemesini ve kişisel performans istatistiklerini görebilsin.
- [x] Kullanıcı odak modunu başlatıp bitirebilsin; gün sonu değerlendirmesi yapabilsin; kaçırdığı görevleri başka tarihe yeniden planlayabilsin. Tekrarlı görev yarın zaten planlıysa yinelenen kopya oluşturulmaz.

## AI sağlayıcıları ve yerel modeller
- [~] Kullanıcı, uyumlu hafif yerel yapay zekâ modellerini listeden seçip cihaza indirebilsin, indirme ilerlemesini görebilsin ve indirdiği modeli kaldırabilsin; indirilen model desteklenen yerel çalışma zamanında cihaz üzerinde kullanılabilsin. Qwen3 0.6B GGUF metin modeli ve deneysel SmolVLM görsel model çifti; kesintide yarım dosya temizliği ve native çalışma zamanı kodu hazır. Gerçek Android/iOS native build ve inference bu ortamda çalıştırılmadı.
- [~] Kullanıcı, bilinen AI servislerinden birini seçebilsin ve kendi API anahtarını ayarlarda güvenli biçimde ekleyebilsin, bağlantıyı doğrulayabilsin, güncelleyebilsin veya silebilsin. OpenAI/GPT, Gemini, Anthropic/Claude ve Groq destekleniyor. Gerçek kullanıcı anahtarıyla servis doğrulaması yapılmadı.
- [x] Sağlayıcı anahtarları cihazın güvenli saklama alanında kalsın; anahtarlar loglara, sunucuya ve uygulama veritabanına yazılmasın; ayarlar ekranı ele geçirilmiş/kötü amaçlı yazılım bulunan cihazda anahtar gizliliğinin garanti edilemeyeceğini açıklasın.

## Hatırlatmalar
- [~] Kullanıcı hatırlatma tercihlerini belirleyebilsin; yaklaşan, geciken veya tamamlanmamış görevler için tercihine göre uygulama bildirimi veya uygulama içi hatırlatma alabilsin. Yaklaşan yerel bildirimler ve ana ekrandaki geciken-görev hatırlatma kartı hazır; gerçek native cihaz bildirimi bu ortamda sınanmadı.
- [~] Görev tarihi, saati veya hatırlatma tercihi değiştiğinde ilgili yerel bildirimler güncellensin; tamamlanan ya da silinen görevin hatırlatması iptal edilsin. Yeniden planlama/iptal kodu hazır; gerçek native cihaz bildirimi bu ortamda sınanmadı.

## Kilo ve vücut eğilimi
- [x] Kullanıcı kilo ölçümünü kg cinsinden tarih ile ekleyebilsin, sonradan düzenleyebilsin veya silebilsin; isteğe bağlı kişisel hedef kilosunu belirleyebilsin.
- [x] Kilo ekranı tüm geçmiş ölçümlerini düzenlenebilir/silinebilir listede ve son ölçümleri zaman içindeki eğilim grafiğinde gösterebilsin; hedef girilmişse hedefe kalan farkı göstersin, tanı veya tedavi iddiasında bulunmasın.

## Kalori, makrolar ve su takibi
- [x] Kullanıcı yiyecekleri öğün kaydı olarak ekleyebilsin; yiyecek adı, porsiyon gramı, kcal, protein, karbonhidrat ve yağ değerlerini düzenleyebilsin veya kaydı silebilsin.
- [x] Uygulama günün toplam kalorisini ve makrolarını hesaplayıp kullanıcı tarafından belirlenen günlük kalori, protein, karbonhidrat ve yağ hedefleriyle karşılaştırabilsin; tahmini değerleri açıkça işaretlesin.
- [x] Kullanıcı su miktarını ekleyip günlük toplamı ve kişisel su hedefindeki ilerlemeyi görebilsin.

## Fotoğraftan besin tahmini
- [x] Kullanıcı kamerayla fotoğraf çekebilsin veya galeriden öğün fotoğrafı seçebilsin; taramadan önce görseli ve kullanılacak sağlayıcıyı görebilsin.
- [~] Görsel tarama için Groq, OpenAI/GPT, Google Gemini ve Anthropic/Claude sağlayıcı seçenekleri bulunsun. Kullanıcı bu servislerden birine ait kendi API anahtarını cihazda güvenli biçimde ekleyip doğrulayabilsin; seçtiği servis anahtarı yoksa tarama başlatılmasın. Dört anahtarı birden girme zorunluluğu olmasın. Dört provider adapterı ve key gate uygulanıp derlendi; gerçek API key/model endpoint çağrısı yapılmadı.
- [x] Analiz yiyecek adı için en yakın eşleşmeleri, tahmini porsiyon/gramı, kalori ve makro değerlerini ve modelin güven düzeyini göstersin; birden fazla olası yiyecek bulunursa alternatifleri sunsun. Sonuç yaklaşık tahmin olarak işaretlensin; kullanıcı porsiyon ve değerleri düzenleyip açıkça onaylamadan öğün günlüğüne kaydedilmesin.
- [x] Fotoğrafın seçilen bulut sağlayıcısına doğrudan gönderileceği kullanıcıya açıkça bildirilsin; fotoğraf İvme sunucusuna veya veritabanına yüklenmesin ya da kalıcı tutulmasın. Sağlayıcının kendi veri/gizlilik koşulları ayrıca bildirilsin. Analiz için oluşturulan sıkıştırılmış geçici dosya istek tamamlanınca silinir; tarayıcı kapatılınca görsel state'i temizlenir.
- [~] Mevcut Qwen3 0.6B metin modeli görsel analiz sunmuyorsa onu görsel model gibi göstermesin. Uyumlu, küçük ve gerçekten çalıştırılabilir yerel vision model varsa isteğe bağlı ekle; yoksa bulut sağlayıcılarını zorunlu seçenekler olarak tutup teknik nedeni belirt. SmolVLM-500M-Instruct GGUF ve mmproj birlikte isteğe bağlı/deneysel sunuluyor; gerçek native cihaz inference doğrulanmadı.
- [~] Kilo, öğün, su ve kullanıcı hedefleri misafir cihaz saklamasında ve oturum açılmış kullanıcıya özel hesap eşitlemesinde kalıcı olarak korunabilsin. Yerel-first snapshot ve oturum-korumalı kullanıcı tabloları hazır; gerçek kullanıcı oturumu/çok cihazlı sync akışı denenmedi.

## Bu istekte onaylanan tanılama ve Health Connect kapsamı
- [x] Gemini fotoğraf taraması resmi `generateContent` `v1beta` endpoint'ini kullanıyor; güvenli sağlayıcı/model/durum tanılaması ve endpoint regresyon testi tamamlandı. Gerçek API anahtarıyla canlı çağrı bu ortamda yapılmadı.
- [~] Android Health Connect 5.2.0 ile kullanıcı başlatmalı, son 7 günle sınırlı Android okuma akışı eklendi. İzinler uyku, nabız, adım ve aktif kaloridir; arka plan/geçmiş izni yoktur. Özet ekranda geçici gösterilir, sunucuya/hesaba gönderilmez. Cihaz build'i ve kullanıcının izin vermesiyle HONOR kaynak kayıtlarının görünmesi doğrulanmayı bekliyor.
- [~] Expo config plugin, yalnızca dört Android READ izni ve minimum SDK 26 ayarlandı; prebuild manifest doğrulandı, özet hesaplama testleri eklendi, typecheck/test/lint geçti. Android APK derlemesi ve Health Connect/HONOR gerçek cihaz doğrulaması henüz yapılmadı.

## Canlı konuşma ve manuel uyku günlüğü
- [~] Koçta canlı Türkçe konuşma cihaz içi Whisper ve cihaz TTS ile çalışsın; ses dosyası yazılmasın ve transcript loglanmasın. Kullanıcı durdurduğunda mikrofon önce kapansın, kısa son dilim transcriber hâlâ etkin durumdayken kuyruğa alınsın ve kuyruk boşalana kadar beklenip sonra transcriber bırakılsın. Bu sıralama için kısa konuşma, gecikmiş inference ve timeout testleri eklendi; native inference gerçek cihazda doğrulanmadı.
- [~] Uygulama arka plana geçince veya koç ekranından ayrılınca mikrofon kapansın ve bekleyen transcript atılsın; bu konuşma dış AI sağlayıcısına gönderilmesin. Oturum sonu/background kaynak bırakma gerçek native cihazda doğrulanmadı.
- [~] Desteklenen net sağlık komutları düzenlenebilir taslak olsun; yalnızca açık onay kaydetsin, iptal kaydetmesin ve belirsiz komut otomatik kayıt oluşturmasın. Parser testleri var; UI akışının cihaz testi bekliyor.
- [~] Manuel uyku kayıtları ayrı tarih, süre ve notla eklenebilsin, düzenlenebilsin ve silinebilsin; Health Connect'in geçici özetinden ayrı kalsın. Seçilen geçmiş gün için boş durum o tarihi doğru göstersin. Domain ve owner-scoped eşitleme/migration testleri izole DB'de geçti; cihazdaki ekle/düzenle/sil UI akışı bekliyor. Health Connect verisi uygulama hesabına aktarılmamalı.

## Görsel tasarım ve mobil kullanım
- [x] Türkçe arayüz; sağlanan referanstaki gibi koyu, minimal ve kart tabanlı bir görünüm kullansın. Sıcak amber vurgu, günlük ilerleme göstergeleri ve portre telefonda tek elle kullanılabilir gezinme uygulansın.
- [x] İvme simgesi mobil launcher, splash, Android adaptive icon ve web favicon varlıklarında kullanılsın; mevcut Expo appSlug, scheme ve iOS/Android kimlikleri korunsun.
- [x] Yeni sağlık ekranı aynı koyu-amber kart tasarımını kullansın; kilo, kalori, makro ve su bilgileri küçük telefon ekranında rahat okunabilsin.
