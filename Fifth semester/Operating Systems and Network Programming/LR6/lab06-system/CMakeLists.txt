# Optional CMake build (Visual Studio or MinGW). The .bat scripts do not need CMake.
#   cmake -S . -B build\cmake            (add -G "MinGW Makefiles" for MinGW)
#   cmake --build build\cmake --config Release
cmake_minimum_required(VERSION 3.15)
project(S113MathLab CXX)
set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

foreach(cfg "" _DEBUG _RELEASE _RELWITHDEBINFO _MINSIZEREL)
  set(CMAKE_RUNTIME_OUTPUT_DIRECTORY${cfg} ${CMAKE_SOURCE_DIR}/bin)
  set(CMAKE_ARCHIVE_OUTPUT_DIRECTORY${cfg} ${CMAKE_SOURCE_DIR}/bin)
  set(CMAKE_LIBRARY_OUTPUT_DIRECTORY${cfg} ${CMAKE_SOURCE_DIR}/bin)
endforeach()

if(MSVC)
  set(CMAKE_MSVC_RUNTIME_LIBRARY "MultiThreaded")
  add_compile_options(/utf-8 /EHsc /W3)
else()
  add_compile_options(-Wall -D__USE_MINGW_ANSI_STDIO=1)
  add_link_options(-static-libgcc -static-libstdc++)
endif()

add_library(s113math SHARED src/dll/s113math.cpp)
set_target_properties(s113math PROPERTIES PREFIX "")

add_executable(s113_client src/client/main.cpp src/client/config.cpp src/client/experiments.cpp
                           src/client/export.cpp src/common/winutil.cpp)
target_include_directories(s113_client PRIVATE src/common src/client)
target_link_libraries(s113_client PRIVATE s113math)          # implicit linking: import library

add_executable(s113_launcher src/launcher/launcher.cpp src/common/winutil.cpp)
target_include_directories(s113_launcher PRIVATE src/common)

add_executable(test_s113math tests/test_s113math.cpp)
target_link_libraries(test_s113math PRIVATE s113math)

add_library(s113math_broken SHARED tests/broken_dll/s113math_broken.cpp)
set_target_properties(s113math_broken PROPERTIES PREFIX ""
  RUNTIME_OUTPUT_DIRECTORY ${CMAKE_SOURCE_DIR}/bin/tests
  RUNTIME_OUTPUT_DIRECTORY_RELEASE ${CMAKE_SOURCE_DIR}/bin/tests
  RUNTIME_OUTPUT_DIRECTORY_DEBUG ${CMAKE_SOURCE_DIR}/bin/tests)

if(MINGW)
  target_link_options(s113_client PRIVATE -municode)
  target_link_options(s113_launcher PRIVATE -municode)
endif()

enable_testing()
add_test(NAME s113math_unit COMMAND test_s113math)
