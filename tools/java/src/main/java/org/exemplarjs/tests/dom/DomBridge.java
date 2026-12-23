package org.exemplarjs.tests.dom;

import org.exemplarjs.tests.Json;
import org.exemplarjs.tests.Lines;
import org.exemplarjs.tests.xml.JdkHarness;
import java.io.IOException;
import java.lang.reflect.InvocationHandler;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Method;
import java.lang.reflect.Modifier;
import java.lang.reflect.Proxy;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.IdentityHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.stream.Stream;
import org.w3c.dom.DOMErrorHandler;
import org.w3c.dom.DOMException;
import org.w3c.dom.UserDataHandler;
import org.w3c.dom.bootstrap.DOMImplementationRegistry;

/**
 * Holds the JDK's DOM for tests written in JavaScript. Each stdin line is a request, tab-separated:
 * `load`, `impl`, `free`, `get` or `call` on an object, by its number here or `registry`, or `ret`, the answer to a callback.
 * Each stdout line is an answer, as JSON: a `value`, `method` for a member that is one, nothing for no such member,
 * `message` for an error, with a DOMException's `code`, or `call`, a callback into the test.
 *
 * Answers write an object as `{"object": n}`, its number here, and a function of the test's as `{"function": n}`.
 * Requests write values `z` (null), `b1` or `b0`, `n` and a number, `s` and a
 * percent-encoded string, `h` and an object's number, or `f` and a function's.
 *
 * The argument is how many seconds a test may take, from its first request to its `free`, before this process stops.
 */
public final class DomBridge {
  private DomBridge() {}

  private static final List<Object> objects = new ArrayList<>();
  private static final Map<Integer, Object> callbacks = new HashMap<>();
  /** How each object and callback is written to the test. */
  private static final Map<Object, Object> references = new IdentityHashMap<>();
  private static final ScheduledExecutorService timer =
      Executors.newSingleThreadScheduledExecutor(Thread.ofPlatform().daemon().factory());
  private static long timeLimitSeconds;
  /** What ends this process when the test that is running runs out of time; null between tests. */
  private static Future<?> timeout;

  public static void main(String[] args) throws Exception {
    timeLimitSeconds = Long.parseLong(args[0]);
    serve();
  }

  /** Answers requests until the test returns from a callback, and gives the value it returned; null when stdin ends. */
  static String serve() throws IOException {
    for (String line = Lines.IN.readLine(); line != null; line = Lines.IN.readLine()) {
      // Nothing but the end of the process stops a loop in the JDK.
      if (timeout == null) timeout = timer.schedule(() -> Runtime.getRuntime().halt(1), timeLimitSeconds, TimeUnit.SECONDS);
      String[] fields = line.split("\t", -1);
      if (fields[0].equals("ret")) return fields[1];
      Lines.OUT.println(Json.stringify(handle(fields)));
    }
    return null;
  }

  /** Handles one request, turning what it throws into an answer too. */
  static Map<String, Object> handle(String[] fields) {
    try {
      return switch (fields[0]) {
        case "load" -> value(JdkHarness.builder(fields[2]).parse(Path.of(fields[1]).toUri().toString()));
        case "impl" -> value(JdkHarness.builder(fields[1]).getDOMImplementation());
        case "get" -> get(object(fields[1]), fields[2]);
        case "call" -> call(object(fields[1]), fields[2], fields);
        default -> free();
      };
    } catch (Throwable e) {
      Throwable error = e instanceof InvocationTargetException ? e.getCause() : e;
      if (error instanceof DOMException dom) return Map.of("code", dom.code, "message", String.valueOf(dom.getMessage()));
      return Map.of("message", error.toString());
    }
  }

  /** The object a request names: one held here, by its number, or a new implementation registry. */
  static Object object(String name) throws Exception {
    return name.equals("registry") ? DOMImplementationRegistry.newInstance() : objects.get(Integer.parseInt(name));
  }

  /** Stops the timeout and forgets every object and callback, at the end of a test. */
  static Map<String, Object> free() {
    timeout.cancel(false);
    timeout = null;
    objects.clear();
    callbacks.clear();
    references.clear();
    return Map.of();
  }

  /** The DOM types an object has: the org.w3c.dom interfaces it implements, and its class when that is one of the DOM's. */
  static Stream<Class<?>> domTypes(Class<?> type) {
    Stream<Class<?>> supertypes = Stream.concat(Stream.of(type.getInterfaces()), Stream.ofNullable(type.getSuperclass()));
    boolean isDom = type.getName().startsWith("org.w3c.dom.") && Modifier.isPublic(type.getModifiers());
    return Stream.concat(isDom ? Stream.of(type) : Stream.empty(), supertypes.flatMap(DomBridge::domTypes));
  }

  /** The DOM method of an object with a name and a number of parameters; any number when `parameterCount` is negative. */
  static Optional<Method> findMethod(Object target, String name, int parameterCount) {
    return domTypes(target.getClass())
        .flatMap(type -> Stream.of(type.getMethods()))
        .filter(method -> method.getName().equals(name))
        .filter(method -> parameterCount < 0 || method.getParameterCount() == parameterCount)
        .findFirst();
  }

  /** Reads an attribute, or says that the member is a method or that there is none. */
  static Map<String, Object> get(Object target, String name) throws Exception {
    Optional<Method> getter = findMethod(target, "get" + Character.toUpperCase(name.charAt(0)) + name.substring(1), 0);
    // An attribute such as isId is a method of its own name in Java.
    if (getter.isEmpty() && name.startsWith("is")) getter = findMethod(target, name, 0);
    if (getter.isPresent()) return value(getter.get().invoke(target));
    return findMethod(target, name, -1).isPresent() ? Map.of("method", true) : Map.of();
  }

  /** Calls a method with the arguments that follow its name. */
  static Map<String, Object> call(Object target, String name, String[] fields) throws Exception {
    Object[] arguments = new Object[fields.length - 3];
    Method method = findMethod(target, name, arguments.length)
        .orElseThrow(() -> new NoSuchMethodException("no method " + name + " taking " + arguments.length + " arguments"));
    Class<?>[] types = method.getParameterTypes();
    for (int i = 0; i < arguments.length; i++) arguments[i] = read(fields[i + 3], types[i]);
    return value(method.invoke(target, arguments));
  }

  /** An answer that gives a value. */
  static Map<String, Object> value(Object value) {
    return Collections.singletonMap("value", write(value));
  }

  /** A value as it is written to the test. */
  static Object write(Object value) {
    if (value == null || value instanceof String || value instanceof Boolean || value instanceof Number) return value;
    return references.computeIfAbsent(value, object -> {
      objects.add(object);
      return Map.of("object", objects.size() - 1);
    });
  }

  /** A value the test wrote, as the type a parameter takes. */
  static Object read(String value, Class<?> type) {
    String rest = value.substring(1);
    return switch (value.charAt(0)) {
      case 'z' -> null;
      case 'b' -> rest.equals("1");
      case 's' -> URLDecoder.decode(rest, StandardCharsets.UTF_8);
      case 'h' -> objects.get(Integer.parseInt(rest));
      case 'f' -> callback(Integer.parseInt(rest), type);
      default -> number(Double.parseDouble(rest), type);
    };
  }

  /** A number as the type a parameter takes; a whole number where any object will do. */
  static Object number(double value, Class<?> type) {
    if (type == short.class) return (short) value;
    if (type == int.class || value == Math.rint(value)) return (int) value;
    return value;
  }

  /** A function of the test's as an object of the interface a parameter takes; where any object will do, as a handler of errors and of user data. */
  static Object callback(int number, Class<?> type) {
    Object cached = callbacks.get(number);
    if (cached != null) return cached;
    Class<?>[] interfaces =
        type.isInterface() ? new Class<?>[] {type} : new Class<?>[] {DOMErrorHandler.class, UserDataHandler.class};
    InvocationHandler handler = (proxy, method, arguments) -> {
      if (method.getDeclaringClass() == Object.class) {
        return switch (method.getName()) {
          case "equals" -> proxy == arguments[0];
          case "hashCode" -> System.identityHashCode(proxy);
          default -> "function " + number;
        };
      }
      List<Object> call = new ArrayList<>(List.of(number, method.getName()));
      for (Object argument : arguments == null ? new Object[0] : arguments) call.add(write(argument));
      Lines.OUT.println(Json.stringify(Map.of("call", call)));
      String returned = serve();
      if (returned == null) throw new IllegalStateException("the test ended inside a callback");
      if (method.getReturnType() == void.class) return null;
      // A handler that returns nothing lets the work go on.
      if (method.getReturnType() == boolean.class) return !returned.equals("b0");
      return read(returned, method.getReturnType());
    };
    Object callbackProxy = Proxy.newProxyInstance(DomBridge.class.getClassLoader(), interfaces, handler);
    callbacks.put(number, callbackProxy);
    references.put(callbackProxy, Map.of("function", number));
    return callbackProxy;
  }
}
