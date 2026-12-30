/** Original subject examples; no changes to grading or stored exam schema. */
export const AUTHORING_SUBJECTS = [
  {
    "id": "general",
    "label": "Tổng hợp",
    "hint": "Trắc nghiệm, đúng/sai và trả lời ngắn",
    "sample": "Câu 1: Thủ đô Việt Nam là thành phố nào?\n*A. Hà Nội\nB. Huế\nC. Đà Nẵng\nD. Hải Phòng\n\nCâu 2: Một tuần có bao nhiêu ngày?\nĐáp số: 7",
    "snippets": [["Đáp án", "\nĐáp án: A\n"], ["Lời giải", "\nLời giải: "]]
  },
  {
    "id": "math",
    "label": "Toán",
    "hint": "Phân số, căn, giới hạn, tích phân và bảng số liệu",
    "sample": "Câu 1: Tính $ \\frac{3}{4}+\\frac{1}{4} $.\n*A. $1$\nB. $\\frac{1}{2}$\nC. $2$\nD. $\\frac{3}{8}$\n\nCâu 2: Tìm $x$ biết $2x+1=9$.\nĐáp số: 4",
    "snippets": [
      [
        "Phân số",
        "$\\frac{a}{b}$"
      ],
      [
        "Căn bậc hai",
        "$\\sqrt{x^2+1}$"
      ],
      [
        "Giới hạn",
        "$\\lim_{x\\to0}\\frac{\\sin x}{x}$"
      ],
      [
        "Tích phân",
        "$\\int_0^1 x^2\\,dx$"
      ]
    ]
  },
  {
    "id": "physics",
    "label": "Vật lí",
    "hint": "Đại lượng, đơn vị SI, dao động, sóng và hình minh họa",
    "sample": "Câu 1: Một vật dao động điều hòa theo phương trình $x=6\\cos(4\\pi t-\\pi/3)$ (cm). Biên độ của vật là bao nhiêu?\n*A. $6\\,\\mathrm{cm}$\nB. $4\\pi\\,\\mathrm{cm}$\nC. $3\\,\\mathrm{cm}$\nD. $12\\,\\mathrm{cm}$\n\nCâu 2: Một sóng có bước sóng $2\\,\\mathrm{m}$ và tần số $5\\,\\mathrm{Hz}$. Tính tốc độ truyền sóng theo m/s.\nĐáp số: 10",
    "snippets": [
      [
        "Dao động",
        "$x=A\\cos(\\omega t+\\varphi)$"
      ],
      [
        "Sóng",
        "$v=\\lambda f$"
      ],
      [
        "Đơn vị",
        "$\\mathrm{m/s^2}$"
      ],
      [
        "Vectơ",
        "$\\vec{F}=m\\vec{a}$"
      ]
    ]
  },
  {
    "id": "chemistry",
    "label": "Hóa học",
    "hint": "Chỉ số hóa học, ion, phương trình và nồng độ",
    "sample": "Câu 1: Công thức hóa học của calcium hydroxide là gì?\n*A. $\\mathrm{Ca(OH)_2}$\nB. $\\mathrm{CaO}$\nC. $\\mathrm{CaCl_2}$\nD. $\\mathrm{CaCO_3}$\n\nCâu 2: Hòa tan 1 mol chất tan để tạo thành 2 lít dung dịch. Tính nồng độ mol theo mol/L.\nĐáp số: 0,5",
    "snippets": [
      [
        "Chỉ số",
        "$\\mathrm{Ca(OH)_2}$"
      ],
      [
        "Ion",
        "$\\mathrm{SO_4^{2-}}$"
      ],
      [
        "Phản ứng",
        "$\\mathrm{H_2}+\\mathrm{Cl_2}\\rightarrow2\\mathrm{HCl}$"
      ],
      [
        "Nồng độ",
        "$C_M=\\frac{n}{V}$"
      ]
    ]
  },
  {
    "id": "english",
    "label": "Tiếng Anh",
    "hint": "Reading, grammar, vocabulary và đáp án dạng Answer",
    "sample": "Question 1: Read the sentence: \"Mia cycles to school every day.\" How does Mia travel to school?\n(A) By bus\n(B) By train\n(C) By bicycle\n(D) On foot\nAnswer: C\n\nQuestion 2: Choose the correct word: \"They ___ studying now.\"\n(A) is\n(B) are\n(C) be\n(D) am\nAnswer: B",
    "snippets": [
      [
        "Đọc hiểu",
        "Read the following passage and choose the best answer:\n[Paste the passage here]"
      ],
      [
        "Điền từ",
        "Choose the correct word to complete the sentence: ___"
      ],
      [
        "Đáp án",
        "\nAnswer: A\n"
      ]
    ]
  }
] as const;
export type AuthoringSubject = typeof AUTHORING_SUBJECTS[number]['id'];
