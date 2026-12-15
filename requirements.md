# İvme ürün gereksinimleri

İvme, Türkçe arayüzlü kişisel gelişim ve sağlık takip mobil uygulamasıdır. Mevcut program, takvim, görev, ilerleme, kilo, öğün ve su akışları korunur; ayrıntılı kabul maddeleri [TODO.md](./TODO.md) içinde izlenir.

## Besin fotoğrafı tarama

Kullanıcı kameradan veya galeriden bir öğün görseli seçip desteklenen sağlayıcılardan birinin kendi API anahtarıyla yaklaşık besin analizi alabilir. Fotoğraf seçilen sağlayıcıya doğrudan gönderilir; uygulamanın sunucusuna ya da kullanıcı hesabı veritabanına yüklenmez. Sonuç tahmin olarak sunulur ve kullanıcı düzenleyip onaylamadan öğün günlüğüne kaydedilmez. Hata gösterimi sağlayıcı ve model sorununu anlamaya yetecek bilgi verir; anahtar, fotoğraf, base64 içerik veya tam istek gövdesi göstermez/loglamaz.

## HONOR bilekliği ve Android Health Connect

- HONOR bileklik verileri yalnızca HONOR Health'in Android Health Connect'e paylaştığı kayıtlar üzerinden alınır. HONOR'un özel uygulama veritabanına, özel API'sine veya kullanıcı hesabına doğrudan erişim yapılmaz.
- Özellik Android'de isteğe bağlıdır. İvme yalnızca bu ekranda kullanıcı başlatınca Health Connect izin ekranını açar ve kullanıcının verdiği uyku, nabız, adım ve aktif kalori okuma izinlerine uyar. İzin vermediği kayıt okunmaz.
- Uygulama yalnızca son 7 gün aralığını kullanıcı ön plandayken okur; arka plan veya genişletilmiş geçmiş izni istemez. Adım/aktif kalori özetleri Health Connect agregasyonunu kullanır. Herhangi bir analiz/tanı/tedavi iddiası yapılmaz.
- Okunan kayıtların özeti geçici olarak ekranda gösterilir; İvme hesabına veya sunucusuna eşitlenmez ve bu özellik için uygulama tarafından kalıcı kopya tutulmaz. Sağlayıcı kaynak etiketi gösterilir; HONOR kaynak kaydı görünmüyorsa HONOR Health ve Health Connect eşitleme ayarlarını kontrol etme yönergesi gösterilir.
- Gerçek veri erişimi, Health Connect'in cihazda bulunmasını, HONOR Health'in uygun sürüm/bölgede Health Connect eşitlemesini destekleyip açılmış olmasını ve kullanıcının Android izinlerini vermesini gerektirir.

## Canlı sesli asistan ve manuel uyku günlüğü

- Koç ekranı uygulama içinde canlı, iki yönlü konuşma sunar; ses dosyası kaydedip daha sonra yazıya çevirme akışı değildir. Varsayılan konuşma tanıma cihaz içinde çalışır; Whisper'a ses çıktı dosyası yolu verilmez ve PCM akışı bellekte işlenir. Transcriber ve geçici transcript durumu oturum sonunda bırakılır; transcript loglanmaz.
- Kullanıcı konuşmayı durdurduğunda mikrofon yakalaması beklemeden kapanır; yalnızca bellekteki son dilim çözümlenmesi için transcriber etkin kalır ve kuyruk boşalınca durdurulup bırakılır. Uygulama arka plana geçerse veya koç ekranı kapanırsa mikrofon kapatılır, konuşma atılır ve dış sağlayıcıya gönderilmez.
- Varsayılan sesli yanıt cihazın metinden-sese özelliğini kullanır. Koç yanıtı, kullanıcının mevcut seçili yerel/bulut AI sağlayıcısına göre üretilir. Bulut sağlayıcısı seçiliyse konuşmadan çıkan metnin o servise gönderilebileceği kullanıcıya açıkça anlatılır.
- “Bugün 8 saat uyudum” gibi net desteklenen komutlar kural tabanlı ayrıştırılır ve düzenlenebilir bir taslak olarak sunulur. Hiçbir kayıt, kullanıcı düzenleyip açıkça onaylamadan kaydedilmez. Belirsiz veya desteklenmeyen komut otomatik kayıt oluşturmaz; taslak iptal edilebilir.
- Manuel uyku günlüğü tarih, süre ve isteğe bağlı not saklar; cihazda yerel olarak kalıcıdır ve oturum açıldığında wellness hesabı eşitlemesine katılır. Bu manuel veri Health Connect kaydından ayrı tutulur ve “Sağlık” ekranında ayrıca görünür.
- Health Connect'ten okunan uyku/nabız/adım/aktif kalori verisi yalnızca izin verilen Android Health Connect yolunda geçici kalır; manuel uyku günlüğü bu kısıtı değiştirmez. HONOR'un özel veritabanına/API'sine doğrudan erişim yapılmaz.
- Expo Go, uygulamanın genel ekranlarını açabilmelidir; Expo Go'da bulunmayan özel yerel modüller başlangıçta yüklenmemeli ve ilgili ekranlarda özelliğin kullanılamadığı açıkça belirtilmelidir. Yerel ses tanıma, yerel LLM/görsel çıkarım ve Health Connect için Android/iOS özel geliştirme derlemesi gerekir. Web Preview veya Expo Go'da bu native işlevlerin çalıştığı iddia edilmez.
- ElevenLabs bu geliştirme/test turunda çağrılmaz; anahtar istenmez. Varsayılan yerel ses akışı çalışmaya öncelik verir; harici ses sağlayıcısı ancak ileride ayrı seçme/aktarım onayıyla açılır.
