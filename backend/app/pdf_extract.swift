import Foundation
import PDFKit

guard CommandLine.arguments.count == 2,
      let document = PDFDocument(url: URL(fileURLWithPath: CommandLine.arguments[1])),
      !document.isLocked else { exit(1) }
let pages = (0..<document.pageCount).map { document.page(at: $0)?.string ?? "" }
print(pages.joined(separator: "\u{000C}"), terminator: "")
