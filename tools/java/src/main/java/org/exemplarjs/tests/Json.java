package org.exemplarjs.tests;

import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

/** JSON as the harnesses and drivers write their answers. */
public final class Json {
  private Json() {}

  /** A value as JSON: a map with string keys as an object, a list or numbers as an array, a string as a literal, and null or a boolean as itself. */
  public static String stringify(Object value) {
    if (value instanceof Map<?, ?> map)
      return map.entrySet().stream().map(entry -> stringify(entry.getKey()) + ":" + stringify(entry.getValue())).collect(Collectors.joining(",", "{", "}"));
    if (value instanceof double[] numbers) return Arrays.toString(numbers);
    if (value instanceof List<?> list) return list.stream().map(Json::stringify).collect(Collectors.joining(",", "[", "]"));
    return value instanceof String text ? quoted(text) : String.valueOf(value);
  }

  /** A JSON string literal, every character but printable ASCII written as an escape. */
  private static String quoted(String text) {
    StringBuilder out = new StringBuilder("\"");
    for (int i = 0; i < text.length(); i++) {
      char c = text.charAt(i);
      if (c == '"' || c == '\\') out.append('\\').append(c);
      else if (c < ' ' || c > '~') out.append(String.format("\\u%04x", (int) c));
      else out.append(c);
    }
    return out.append('"').toString();
  }
}
