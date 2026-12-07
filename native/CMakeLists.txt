cmake_minimum_required(VERSION 3.16)
project(veriq_native VERSION 0.1.0 LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

add_executable(veriq_native veriq_native.cpp)

if(WIN32)
  target_link_libraries(veriq_native PRIVATE ws2_32)
endif()

if(MSVC)
  target_compile_options(veriq_native PRIVATE /W4)
else()
  target_compile_options(veriq_native PRIVATE -Wall -Wextra -O2)
endif()
