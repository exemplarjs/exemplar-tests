package org.exemplarjs.tests;

import java.io.BufferedReader;
import java.io.FileDescriptor;
import java.io.FileOutputStream;
import java.io.InputStreamReader;
import java.io.PrintStream;
import java.nio.charset.StandardCharsets;

/** The line protocol the harnesses speak: one request a line on stdin, its fields divided by tabs, and one answer a line on stdout, as JSON. */
public final class Lines {
  /** Standard input and output, as UTF-8; output is sent a line at a time. */
  public static final BufferedReader IN = new BufferedReader(new InputStreamReader(System.in, StandardCharsets.UTF_8));
  public static final PrintStream OUT = new PrintStream(new FileOutputStream(FileDescriptor.out), true, StandardCharsets.UTF_8);

  private Lines() {}

  /** Handles one request, returning a value `Json` can write. */
  @FunctionalInterface
  public interface RequestHandler {
    Object handle(String[] fields) throws Exception;
  }

  /** Answers every request on stdin, in UTF-8, until stdin ends. */
  public static void serve(RequestHandler handler) throws Exception {
    for (String line = IN.readLine(); line != null; line = IN.readLine()) OUT.println(Json.stringify(handler.handle(line.split("\t", -1))));
  }
}
