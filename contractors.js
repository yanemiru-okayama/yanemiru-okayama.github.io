// 業者ごとの設定。URLの最後に ?c=<ID> を付けると、その業者の名前・単価で概算を出します（例：/?c=demo）。
// name   … 画面に出す会社名
// email  … 「メールで相談する」の宛先（空なら宛先なしでメールアプリが開きます）
// tel    … 「電話で相談する」の番号（空ならボタンを出しません）
// works  … 最初にチェックを入れる工事（wall=外壁、roof=屋根、flat=屋上・ベランダ防水）
// region … true にすると、市町村ごとの相場の調整もかけます（ふつうは false）
// prices … 標準と違う単価だけを書きます（業者向け設定 ?admin の「書き出す」で作れます）
window.YANE_CONTRACTORS = {
  demo: {
    name: "サンプル塗装店（デモ）",
    email: "",
    tel: "",
    works: ["wall", "roof", "flat"],
    region: false,
    prices: { wall_si: 1900, wall_fu: 2400, wall_mu: 2800, ashiba: 750 }
  }
};
